import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmNotificationChannel } from './entities/srm-notification-channel.entity';
import { SrmNotificationLog } from './entities/srm-notification-log.entity';
import { SysUser } from '../system/entities/sys-user.entity';

/**
 * 消息渠道服务（D5）。
 *
 * 在原有「站内通知 + 邮件」的基础上扩展为**可配置多渠道**：
 * - INBOX   站内信（永远开启）
 * - EMAIL   邮件（SMTP）
 * - SMS     短信（HTTP 第三方网关）
 * - WECHAT  企业微信机器人 Webhook
 * - DINGTALK 钉钉机器人 Webhook
 * - WEBHOOK 自定义 Webhook（对接内部系统）
 *
 * 渠道在后台可配置（表 srm_notification_channel），
 * 按业务类型（bizType）决定走哪些渠道，优先级高的先执行。
 *
 * 设计原则：**通知失败绝不能阻断业务**，
 * 所有渠道异常都吞掉并写 srm_notification_log，便于排查。
 */
export interface DispatchPayload {
  userId?: number;
  title: string;
  content?: string;
  type?: string;
  bizType?: string;
  bizId?: number;
  bizNo?: string;
}

@Injectable()
export class NotificationChannelService {
  private readonly logger = new Logger('NotifyChannel');

  constructor(
    @InjectRepository(SrmNotificationChannel)
    private readonly channelRepo: Repository<SrmNotificationChannel>,
    @InjectRepository(SrmNotificationLog)
    private readonly logRepo: Repository<SrmNotificationLog>,
    @InjectRepository(SysUser)
    private readonly userRepo: Repository<SysUser>,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------
  // 配置管理
  // ---------------------------------------------------------------

  async listChannels() {
    return this.channelRepo.find({ order: { priority: 'DESC', id: 'ASC' } });
  }

  async saveChannel(data: any) {
    if (data.id) {
      const row = await this.channelRepo.findOne({ where: { id: data.id } });
      if (!row) throw new Error('渠道不存在');
      await this.channelRepo.save({ ...row, ...data });
    } else {
      await this.channelRepo.save(this.channelRepo.create(data));
    }
    return this.listChannels();
  }

  async removeChannel(id: number) {
    await this.channelRepo.softDelete(id);
  }

  // ---------------------------------------------------------------
  // 分发
  // ---------------------------------------------------------------

  /**
   * 按业务类型把一条消息分发到所有匹配渠道。
   */
  async dispatch(payload: DispatchPayload): Promise<{ sent: number; failed: number }> {
    const channels = await this.channelRepo.find({
      where: { status: 1 },
      order: { priority: 'DESC' },
    });

    const matched = channels.filter((c) => this.matchBizType(c, payload.bizType));
    let sent = 0;
    let failed = 0;

    for (const channel of matched) {
      const ok = await this.sendToChannel(channel, payload);
      if (ok) sent += 1;
      else failed += 1;
    }

    return { sent, failed };
  }

  /** 渠道是否适用该业务类型 */
  private matchBizType(channel: SrmNotificationChannel, bizType?: string): boolean {
    if (!channel.bizTypes) return true;
    const list = channel.bizTypes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!list.length) return true;
    if (!bizType) return false;
    return list.includes(bizType);
  }

  /** 发送到指定渠道 */
  private async sendToChannel(
    channel: SrmNotificationChannel,
    payload: DispatchPayload,
  ): Promise<boolean> {
    const log = this.logRepo.create({
      channelCode: channel.channelCode,
      userId: payload.userId ?? null,
      title: payload.title,
      content: payload.content ?? null,
      bizType: payload.bizType ?? null,
      bizId: payload.bizId ?? null,
      bizNo: payload.bizNo ?? null,
      sendStatus: 0,
    });

    try {
      const target = await this.resolveTarget(channel, payload);
      log.target = target.address ?? null;

      switch (channel.channelCode) {
        case 'INBOX':
          // 站内信由 NotificationService 处理，这里只记日志
          await this.logRepo.save({ ...log, sendStatus: 1 });
          return true;

        case 'EMAIL':
          await this.sendEmail(target.address, payload);
          break;

        case 'SMS':
          await this.sendSms(target.address, payload, channel);
          break;

        case 'WECHAT':
        case 'DINGTALK':
          await this.sendRobot(channel.channelCode, target.address, payload, channel);
          break;

        case 'WEBHOOK':
          await this.sendWebhook(target.address, payload, channel);
          break;

        default:
          // 未知渠道视为跳过，不算失败
          await this.logRepo.save({ ...log, sendStatus: 1 });
          return true;
      }

      await this.logRepo.save({ ...log, sendStatus: 1 });
      return true;
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      this.logger.warn(`渠道「${channel.channelCode}」发送失败：${msg}`);
      await this.logRepo.save({
        ...log,
        sendStatus: 2,
        errorMsg: msg.slice(0, 500),
      });
      return false;
    }
  }

  /**
   * 解析收件目标。
   * 配置里可以写死地址（渠道级通知），也可以按用户查（定向通知）。
   */
  private async resolveTarget(
    channel: SrmNotificationChannel,
    payload: DispatchPayload,
  ): Promise<{ address: string }> {
    const cfg = this.parseConfig(channel.config);

    if (payload.userId) {
      const user = await this.userRepo.findOne({ where: { id: payload.userId } });
      if (user) {
        const address =
          channel.channelCode === 'EMAIL'
            ? user.email
            : channel.channelCode === 'SMS'
              ? user.phone
              : '';
        if (address) return { address };
      }
    }

    return { address: cfg.address ?? cfg.webhook ?? '' };
  }

  // ---------------------------------------------------------------
  // 各渠道实现
  // ---------------------------------------------------------------

  private async sendEmail(address: string, payload: DispatchPayload) {
    if (!address) throw new Error('收件邮箱为空');
    const host = this.config.get<string>('SMTP_HOST', '');
    if (!host) {
      this.logger.log(`[邮件未发送：未配置 SMTP_HOST] → ${address} ${payload.title}`);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const nodemailer = require('nodemailer');
    const port = Number(this.config.get<string>('SMTP_PORT', '465'));
    const secure = this.config.get<string>('SMTP_SECURE', 'true') === 'true';
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: {
        user: this.config.get<string>('SMTP_USER', ''),
        pass: this.config.get<string>('SMTP_PASSWORD', ''),
      },
    });
    await transporter.sendMail({
      from: this.config.get<string>('SMTP_FROM', 'srm@example.com'),
      to: address,
      subject: payload.title,
      text: payload.content ?? payload.title,
    });
  }

  private async sendSms(
    address: string,
    payload: DispatchPayload,
    channel: SrmNotificationChannel,
  ) {
    if (!address) throw new Error('手机号为空');
    const cfg = this.parseConfig(channel.config);
    const url = cfg.gatewayUrl;
    if (!url) {
      this.logger.log(`[短信未发送：未配置 gatewayUrl] → ${address} ${payload.title}`);
      return;
    }
    const body = new URLSearchParams({
      phone: address,
      content: `${payload.title} ${payload.content ?? ''}`.slice(0, 500),
    });
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}),
      },
      body: body.toString(),
    });
    if (!resp.ok) {
      throw new Error(`短信网关返回 HTTP ${resp.status}`);
    }
  }

  private async sendRobot(
    code: string,
    address: string,
    payload: DispatchPayload,
    channel: SrmNotificationChannel,
  ) {
    if (!address) throw new Error('机器人 Webhook 地址为空');
    const cfg = this.parseConfig(channel.config);
    const text = `**${payload.title}**\n${payload.content ?? ''}`;

    // 企业微信 / 钉钉的报文格式不同
    const body =
      code === 'WECHAT'
        ? { msgtype: 'markdown', markdown: { content: text } }
        : { msgtype: 'text', text: { content: text } };

    const resp = await fetch(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`机器人返回 HTTP ${resp.status}`);
    }
    const text2 = await resp.text();
    if (code === 'DINGTALK' && text2.includes('errcode')) {
      throw new Error(`钉钉返回错误：${text2.slice(0, 200)}`);
    }
    if (cfg.secret) {
      // 预留：带签名的机器人（加签模式）
      this.logger.log(`[机器人带签名，签名值 ${cfg.secret.slice(0, 6)}…]`);
    }
  }

  private async sendWebhook(
    address: string,
    payload: DispatchPayload,
    channel: SrmNotificationChannel,
  ) {
    if (!address) throw new Error('Webhook 地址为空');
    const cfg = this.parseConfig(channel.config);
    const resp = await fetch(address, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}),
      },
      body: JSON.stringify({
        title: payload.title,
        content: payload.content,
        type: payload.type,
        bizType: payload.bizType,
        bizId: payload.bizId,
        bizNo: payload.bizNo,
      }),
    });
    if (!resp.ok) {
      throw new Error(`Webhook 返回 HTTP ${resp.status}`);
    }
  }

  // ---------------------------------------------------------------
  // 日志
  // ---------------------------------------------------------------

  async logs(query: { channelCode?: string; sendStatus?: number; page?: number; pageSize?: number }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 20);
    const qb = this.logRepo.createQueryBuilder('l');
    if (query.channelCode) {
      qb.andWhere('l.channelCode = :code', { code: query.channelCode });
    }
    if (query.sendStatus !== undefined) {
      qb.andWhere('l.sendStatus = :status', { status: query.sendStatus });
    }
    const [list, total] = await qb
      .orderBy('l.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 重试失败的消息 */
  async retryLog(id: number) {
    const row = await this.logRepo.findOne({ where: { id } });
    if (!row) throw new Error('日志不存在');
    const channel = await this.channelRepo.findOne({
      where: { channelCode: row.channelCode },
    });
    if (!channel) throw new Error('渠道不存在');
    const ok = await this.sendToChannel(channel, {
      userId: row.userId ?? undefined,
      title: row.title,
      content: row.content ?? undefined,
      bizType: row.bizType ?? undefined,
      bizId: row.bizId ?? undefined,
      bizNo: row.bizNo ?? undefined,
    });
    if (ok) {
      await this.logRepo.update(id, {
        sendStatus: 1,
        errorMsg: null,
        retryCount: (row.retryCount ?? 0) + 1,
      });
    }
    return ok;
  }

  private parseConfig(text?: string | null): Record<string, any> {
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { SrmNotification } from './entities/srm-notification.entity';
import { SysUser } from './entities/sys-user.entity';

/**
 * 通知服务：站内通知 + 邮件（可选）。
 *
 * 站内通知始终落库（srm_notification），前端铃铛直接读；
 * 邮件通道通过 SMTP 配置启用，未配置时自动跳过，不影响主流程。
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger('Notification');

  constructor(
    @InjectRepository(SrmNotification)
    private readonly repo: Repository<SrmNotification>,
    @InjectRepository(SysUser)
    private readonly userRepo: Repository<SysUser>,
    private readonly config: ConfigService,
  ) {}

  /** 所有超级管理员 id（审批人） */
  async adminIds(): Promise<number[]> {
    const rows = await this.userRepo.find({
      where: { isAdmin: 1, status: 1 },
      select: ['id'],
    });
    return rows.map((r) => Number(r.id));
  }

  /** 给所有管理员发一条通知 */
  async notifyAdmins(params: {
    title: string;
    content?: string;
    type?: string;
    bizType?: string;
    bizId?: number;
    bizNo?: string;
  }) {
    const ids = await this.adminIds();
    if (!ids.length) return [];
    return this.sendMany(ids, params);
  }

  /** 发站内通知 */
  async send(params: {
    userId: number;
    title: string;
    content?: string;
    type?: string;
    bizType?: string;
    bizId?: number;
    bizNo?: string;
  }) {
    try {
      return await this.repo.save(
        this.repo.create({
          userId: params.userId,
          title: params.title,
          content: params.content ?? null,
          type: params.type ?? 'SYSTEM',
          bizType: params.bizType ?? null,
          bizId: params.bizId ?? null,
          bizNo: params.bizNo ?? null,
          readStatus: 0,
        }),
      );
    } catch (e) {
      this.logger.warn(`写站内通知失败：${(e as Error).message}`);
      return null;
    }
  }

  /** 批量发站内通知 */
  async sendMany(
    userIds: number[],
    params: Omit<Parameters<NotificationService['send']>[0], 'userId'>,
  ) {
    if (!userIds?.length) return [];
    try {
      return await this.repo.save(
        userIds.map((userId) =>
          this.repo.create({
            userId,
            title: params.title,
            content: params.content ?? null,
            type: params.type ?? 'SYSTEM',
            bizType: params.bizType ?? null,
            bizId: params.bizId ?? null,
            bizNo: params.bizNo ?? null,
            readStatus: 0,
          }),
        ),
      );
    } catch (e) {
      this.logger.warn(`批量写站内通知失败：${(e as Error).message}`);
      return [];
    }
  }

  /**
   * 发邮件。
   * 未配置 SMTP 时只记日志，不抛错——通知失败不应该阻断业务。
   */
  async sendEmail(params: {
    to: string[];
    subject: string;
    content: string;
  }): Promise<boolean> {
    const to = (params.to || []).filter(Boolean);
    if (!to.length) return false;

    const host = this.config.get<string>('SMTP_HOST', '');
    if (!host) {
      this.logger.log(
        `[邮件未发送：未配置 SMTP_HOST] 收件人=${to.join(',')} 主题=${params.subject}`,
      );
      return false;
    }

    try {
      // 动态加载 nodemailer：未装依赖时不影响服务启动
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
        to: to.join(','),
        subject: params.subject,
        text: params.content,
      });
      this.logger.log(`邮件已发送：${params.subject} → ${to.join(',')}`);
      return true;
    } catch (e) {
      this.logger.warn(`发送邮件失败：${(e as Error).message}`);
      return false;
    }
  }
}

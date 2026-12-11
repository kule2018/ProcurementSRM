import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmPushDevice } from './entities/srm-push-device.entity';

/**
 * 移动端推送服务（D10）。
 *
 * 推送通道按配置走：
 * - `PUSH_DRIVER=webhook`：调用外部推送网关（企业内部统一推送服务）；
 * - `PUSH_DRIVER=log`：只写日志，便于本地联调；
 * - 未配置：自动降级为 log，不影响主流程。
 *
 * 无论走哪个通道，**站内通知**始终会写（由 NotificationService 负责），
 * 移动端下次打开 App 拉取通知列表即可看到。
 */
export interface PushPayload {
  userId: number;
  title: string;
  content?: string;
  bizType?: string;
  bizId?: number;
  bizNo?: string;
  /** 点击跳转的前端路由 */
  route?: string;
}

@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');

  constructor(
    @InjectRepository(SrmPushDevice)
    private readonly deviceRepo: Repository<SrmPushDevice>,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------
  // 设备注册
  // ---------------------------------------------------------------

  /** 注册/更新设备 */
  async register(userId: number, data: {
    deviceToken: string;
    deviceType?: string;
    platform?: string;
    appVersion?: string;
  }) {
    if (!data?.deviceToken) throw new Error('deviceToken 不能为空');
    const existing = await this.deviceRepo.findOne({
      where: { deviceToken: data.deviceToken },
    });
    if (existing) {
      await this.deviceRepo.update(existing.id, {
        userId,
        deviceType: data.deviceType ?? existing.deviceType,
        platform: data.platform ?? existing.platform,
        appVersion: data.appVersion ?? existing.appVersion,
        status: 1,
      });
      return this.deviceRepo.findOne({ where: { id: existing.id } });
    }
    return this.deviceRepo.save(
      this.deviceRepo.create({
        userId,
        deviceToken: data.deviceToken,
        deviceType: data.deviceType ?? 'H5',
        platform: data.platform ?? null,
        appVersion: data.appVersion ?? null,
        status: 1,
      }),
    );
  }

  /** 注销设备 */
  async unregister(userId: number, deviceToken: string) {
    await this.deviceRepo.update(
      { userId, deviceToken },
      { status: 0 },
    );
    return { unregistered: true };
  }

  /** 我的设备列表 */
  async myDevices(userId: number) {
    return this.deviceRepo.find({
      where: { userId },
      order: { id: 'DESC' },
    });
  }

  // ---------------------------------------------------------------
  // 推送
  // ---------------------------------------------------------------

  /**
   * 推送给某个用户的全部设备。
   */
  async pushToUser(payload: PushPayload): Promise<{ total: number; success: number }> {
    const devices = await this.deviceRepo.find({
      where: { userId: payload.userId, status: 1 },
    });
    if (!devices.length) return { total: 0, success: 0 };

    let success = 0;
    for (const device of devices) {
      const ok = await this.pushToDevice(device, payload);
      if (ok) success += 1;
    }
    return { total: devices.length, success };
  }

  /** 批量推送给多个用户 */
  async pushToUsers(
    userIds: number[],
    payload: Omit<PushPayload, 'userId'>,
  ): Promise<{ total: number; success: number }> {
    let total = 0;
    let success = 0;
    for (const userId of userIds) {
      const r = await this.pushToUser({ ...payload, userId });
      total += r.total;
      success += r.success;
    }
    return { total, success };
  }

  /** 推送到单个设备 */
  private async pushToDevice(
    device: SrmPushDevice,
    payload: PushPayload,
  ): Promise<boolean> {
    const driver = (this.config.get<string>('PUSH_DRIVER', 'log') || 'log').toLowerCase();

    if (driver === 'log') {
      this.logger.log(
        `[推送-日志模式] 用户=${payload.userId} 设备=${device.deviceType} ${payload.title}`,
      );
      await this.touch(device.id);
      return true;
    }

    const gateway = this.config.get<string>('PUSH_GATEWAY_URL', '');
    if (!gateway) {
      this.logger.log(`[推送-未配置网关] ${payload.title}`);
      await this.touch(device.id);
      return false;
    }

    try {
      const resp = await fetch(gateway, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.config.get<string>('PUSH_GATEWAY_TOKEN')
            ? {
                Authorization: `Bearer ${this.config.get<string>('PUSH_GATEWAY_TOKEN')}`,
              }
            : {}),
        },
        body: JSON.stringify({
          deviceToken: device.deviceToken,
          deviceType: device.deviceType,
          platform: device.platform,
          title: payload.title,
          content: payload.content,
          bizType: payload.bizType,
          bizId: payload.bizId,
          bizNo: payload.bizNo,
          route: payload.route,
        }),
      });
      if (!resp.ok) {
        this.logger.warn(`推送网关返回 HTTP ${resp.status}`);
        return false;
      }
      await this.touch(device.id);
      return true;
    } catch (e) {
      this.logger.warn(`推送失败：${(e as Error).message}`);
      return false;
    }
  }

  private async touch(deviceId: number) {
    await this.deviceRepo.update(deviceId, { lastPushAt: new Date() });
  }
}

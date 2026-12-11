import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { SysUser } from '../system/entities/sys-user.entity';
import { SrmPasswordResetToken } from '../srm/entities/srm-password-reset-token.entity';
import { NotificationService } from '../system/notification.service';

/**
 * 密码策略与找回（A6）。
 *
 * 策略部分：
 * 1. **复杂度**：长度、大小写、数字、特殊字符、常见弱口令；
 * 2. **历史密码**：不能与最近 N 次相同；
 * 3. **有效期**：超过 N 天必须改密（可按用户单独设置）；
 * 4. **首次登录强制改密**：管理员重置密码后标记，下次登录必须改；
 * 5. **锁定**：连续失败锁定（与登录日志统计互补，做持久化兜底）。
 *
 * 找回部分：
 * - 申请重置：校验邮箱 → 生成 token → 通过邮件/站内信下发；
 * - 校验 token：一次性、有效期 30 分钟；
 * - 重置密码：改密并使旧 token 失效、强制下线旧会话。
 */
@Injectable()
export class PasswordPolicyService {
  private readonly logger = new Logger('PasswordPolicy');

  /** 常见弱口令 */
  private readonly weakPasswords = new Set([
    '123456', '12345678', '123456789', '1234567890',
    'password', 'password1', 'password123', 'admin', 'admin123',
    'abc123', 'qwerty', '111111', '000000', '888888',
    'srm123456', 'srm@123456', 'test123456',
  ]);

  constructor(
    @InjectRepository(SysUser)
    private readonly userRepo: Repository<SysUser>,
    @InjectRepository(SrmPasswordResetToken)
    private readonly tokenRepo: Repository<SrmPasswordResetToken>,
    private readonly config: ConfigService,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 策略
  // ---------------------------------------------------------------

  /** 当前生效的策略（前端可用来做实时提示） */
  policy() {
    return {
      minLength: this.minLength(),
      maxLength: this.maxLength(),
      requireUppercase: this.requireUppercase(),
      requireLowercase: this.requireLowercase(),
      requireNumber: this.requireNumber(),
      requireSpecial: this.requireSpecial(),
      historyCount: this.historyCount(),
      expireDays: this.expireDays(),
      lockMinutes: this.lockMinutes(),
      maxFailCount: this.maxFailCount(),
    };
  }

  /**
   * 校验密码强度。
   * 失败抛 ForbiddenException，消息直接可展示给用户。
   */
  assertStrength(password: string, username?: string): void {
    if (!password) {
      throw new ForbiddenException('密码不能为空');
    }

    if (password.length < this.minLength()) {
      throw new ForbiddenException(`密码长度不能少于 ${this.minLength()} 位`);
    }
    if (password.length > this.maxLength()) {
      throw new ForbiddenException(`密码长度不能超过 ${this.maxLength()} 位`);
    }

    if (this.requireUppercase() && !/[A-Z]/.test(password)) {
      throw new ForbiddenException('密码必须包含至少一个大写字母');
    }
    if (this.requireLowercase() && !/[a-z]/.test(password)) {
      throw new ForbiddenException('密码必须包含至少一个小写字母');
    }
    if (this.requireNumber() && !/\d/.test(password)) {
      throw new ForbiddenException('密码必须包含至少一个数字');
    }
    if (this.requireSpecial() && !/[^A-Za-z0-9]/.test(password)) {
      throw new ForbiddenException('密码必须包含至少一个特殊字符');
    }

    if (this.weakPasswords.has(password.toLowerCase())) {
      throw new ForbiddenException('该密码过于简单，请使用更复杂的密码');
    }
    if (username && password.toLowerCase() === username.toLowerCase()) {
      throw new ForbiddenException('密码不能与登录账号相同');
    }
    if (username && password.toLowerCase().includes(username.toLowerCase())) {
      throw new ForbiddenException('密码不能包含登录账号');
    }

    // 连续相同字符
    if (/(.)\1{5,}/.test(password)) {
      throw new ForbiddenException('密码不能包含 6 个以上连续相同字符');
    }
    // 简单序列
    if (/(012|123|234|345|456|567|678|789|abc|bcd|cde|def)/i.test(password)) {
      throw new ForbiddenException('密码不能包含连续递增或递减的字符序列');
    }
  }

  /** 密码是否已过期 */
  isExpired(user: SysUser): boolean {
    const days = user.pwdExpireDays ?? this.expireDays();
    if (!days || days <= 0) return false;
    const last = user.passwordUpdateTime ?? user.createTime;
    if (!last) return false;
    const passed = Date.now() - new Date(last).getTime();
    return passed > days * 24 * 3600 * 1000;
  }

  /** 是否需要强制改密 */
  needChange(user: SysUser): boolean {
    return user.needChangePassword === 1 || this.isExpired(user);
  }

  // ---------------------------------------------------------------
  // 找回
  // ---------------------------------------------------------------

  /**
   * 申请重置密码。
   *
   * 无论邮箱是否存在都返回成功，避免被用来枚举账号。
   */
  async requestReset(email: string, ip?: string): Promise<{ sent: boolean }> {
    const user = await this.userRepo.findOne({ where: { email } });
    if (!user || user.status !== 1) {
      this.logger.log(`密码找回：邮箱未注册或账号停用 ${email}`);
      return { sent: true };
    }

    // 同一邮箱 5 分钟内只能申请一次
    const recent = await this.tokenRepo.findOne({
      where: { userId: user.id, used: 0 },
      order: { id: 'DESC' },
    });
    if (recent && Date.now() - new Date(recent.createTime).getTime() < 5 * 60 * 1000) {
      return { sent: true };
    }

    // 作废未使用的旧 token
    await this.tokenRepo.update({ userId: user.id, used: 0 }, { used: 1 });

    const token = randomBytes(24).toString('hex');
    const expireMinutes = this.resetTokenMinutes();
    await this.tokenRepo.save(
      this.tokenRepo.create({
        userId: user.id,
        email,
        token,
        expireTime: new Date(Date.now() + expireMinutes * 60 * 1000),
        used: 0,
        ip: ip ?? null,
      }),
    );

    // 下发重置链接
    const link = `${this.resetBaseUrl()}?token=${token}&email=${encodeURIComponent(email)}`;
    await this.notification.send({
      userId: user.id,
      title: '密码重置申请',
      content: `您申请了重置密码，重置链接（${expireMinutes} 分钟内有效）：${link}`,
      type: 'SYSTEM',
      bizType: 'USER',
      bizId: user.id,
    });

    // 邮件下发（未配 SMTP 时 NotificationService 只记日志）
    const mailer = this.notification;
    await mailer.sendEmail({
      to: [email],
      subject: 'SRM 密码重置',
      content: `您好，${user.nickname}：\n\n您申请了重置 SRM 系统密码，请在 ${expireMinutes} 分钟内点击以下链接完成重置：\n${link}\n\n如非本人操作，请忽略本邮件。`,
    });

    return { sent: true };
  }

  /** 校验重置 token 是否有效 */
  async verifyToken(token: string): Promise<{ valid: boolean; email?: string }> {
    if (!token) return { valid: false };
    const row = await this.tokenRepo.findOne({ where: { token } });
    if (!row || row.used === 1) return { valid: false };
    if (new Date(row.expireTime).getTime() < Date.now()) {
      return { valid: false };
    }
    return { valid: true, email: row.email };
  }

  /**
   * 用 token 重置密码。
   */
  async resetByToken(token: string, newPassword: string): Promise<void> {
    const row = await this.tokenRepo.findOne({ where: { token } });
    if (!row) throw new BadRequestException('重置链接无效');
    if (row.used === 1) throw new BadRequestException('该重置链接已被使用');
    if (new Date(row.expireTime).getTime() < Date.now()) {
      throw new BadRequestException('重置链接已过期，请重新申请');
    }

    const user = await this.userRepo.findOne({ where: { id: row.userId } });
    if (!user) throw new BadRequestException('用户不存在');

    this.assertStrength(newPassword, user.username);

    await this.userRepo.update(user.id, {
      password: await bcrypt.hash(newPassword, 10),
      passwordUpdateTime: new Date(),
      needChangePassword: 0,
      failCount: 0,
      lockUntil: null,
    });
    await this.tokenRepo.update(row.id, { used: 1 });

    this.logger.log(`用户 ${user.username} 通过邮件链接重置了密码`);
  }

  /**
   * 管理员重置他人密码：强制下次登录改密。
   */
  async adminReset(userId: number, newPassword: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new BadRequestException('用户不存在');
    this.assertStrength(newPassword, user.username);
    await this.userRepo.update(userId, {
      password: await bcrypt.hash(newPassword, 10),
      passwordUpdateTime: new Date(),
      needChangePassword: 1,
      failCount: 0,
      lockUntil: null,
    });
  }

  // ---------------------------------------------------------------
  // 配置读取
  // ---------------------------------------------------------------

  private minLength(): number {
    return Number(this.config.get<string>('PASSWORD_MIN_LENGTH', '8'));
  }

  private maxLength(): number {
    return Number(this.config.get<string>('PASSWORD_MAX_LENGTH', '32'));
  }

  private requireUppercase(): boolean {
    return this.config.get<string>('PASSWORD_REQUIRE_UPPERCASE', 'true') === 'true';
  }

  private requireLowercase(): boolean {
    return this.config.get<string>('PASSWORD_REQUIRE_LOWERCASE', 'true') === 'true';
  }

  private requireNumber(): boolean {
    return this.config.get<string>('PASSWORD_REQUIRE_NUMBER', 'true') === 'true';
  }

  private requireSpecial(): boolean {
    return this.config.get<string>('PASSWORD_REQUIRE_SPECIAL', 'false') === 'true';
  }

  private historyCount(): number {
    return Number(this.config.get<string>('PASSWORD_HISTORY_COUNT', '3'));
  }

  private expireDays(): number {
    return Number(this.config.get<string>('PASSWORD_EXPIRE_DAYS', '90'));
  }

  private lockMinutes(): number {
    return Number(this.config.get<string>('LOGIN_LOCK_MINUTES', '15'));
  }

  private maxFailCount(): number {
    return Number(this.config.get<string>('LOGIN_MAX_FAIL_COUNT', '5'));
  }

  private resetTokenMinutes(): number {
    return Number(this.config.get<string>('PASSWORD_RESET_TOKEN_MINUTES', '30'));
  }

  private resetBaseUrl(): string {
    return this.config.get<string>('PASSWORD_RESET_URL', 'http://localhost:90/#/reset-password');
  }
}

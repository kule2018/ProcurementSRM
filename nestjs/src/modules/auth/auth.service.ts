import { Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { SysUser } from '../system/entities/sys-user.entity';
import { SysTokenBlacklist } from '../system/entities/sys-token-blacklist.entity';
import { SysLoginLog } from '../system/entities/sys-login-log.entity';
import { ERROR_CODE } from '../../common/error-code';
import { PasswordPolicyService } from './password-policy.service';

export interface LoginContext {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(SysUser) private readonly userRepo: Repository<SysUser>,
    @InjectRepository(SysTokenBlacklist)
    private readonly blacklistRepo: Repository<SysTokenBlacklist>,
    @InjectRepository(SysLoginLog)
    private readonly loginLogRepo: Repository<SysLoginLog>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly passwordPolicy: PasswordPolicyService,
  ) {}

  // ---------------------------------------------------------------- 登录

  async login(username: string, password: string, ctx: LoginContext = {}) {
    const user = await this.userRepo.findOne({ where: { username } });

    // 账号不存在也要记一条失败日志，否则无法锁定暴力破解
    if (!user) {
      await this.writeLoginLog(null, username, ctx, 0, '账号不存在');
      throw new UnauthorizedException('账号或密码错误');
    }

    if (user.status !== 1) {
      await this.writeLoginLog(user.id, username, ctx, 0, '账号已停用');
      throw new ForbiddenException('账号已停用，请联系管理员');
    }

    // 持久化锁定检查（登录日志统计之外的兜底）
    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      const minutes = Math.ceil(
        (new Date(user.lockUntil).getTime() - Date.now()) / 60000,
      );
      await this.writeLoginLog(user.id, username, ctx, 0, '账号已锁定');
      throw new ForbiddenException(`账号已锁定，请 ${minutes} 分钟后再试`);
    }

    // 失败次数锁定
    await this.assertNotLocked(username, ctx);

    const matched = await bcrypt.compare(password, user.password);
    if (!matched) {
      await this.writeLoginLog(user.id, username, ctx, 0, '密码错误');
      await this.incrFailCount(user);
      const failCount = await this.recentFailCount(username);
      const max = this.maxFailCount();
      if (failCount >= max) {
        throw new ForbiddenException(
          `密码错误次数过多，账号已锁定 ${this.lockMinutes()} 分钟，请稍后再试`,
        );
      }
      throw new UnauthorizedException(
        `账号或密码错误（还可尝试 ${max - failCount} 次）`,
      );
    }

    // 登录成功：清零失败计数
    await this.userRepo.update(user.id, {
      lastLoginAt: new Date(),
      failCount: 0,
      lockUntil: null,
    });
    await this.writeLoginLog(user.id, username, ctx, 1, '登录成功');

    const token = await this.issueToken(user);

    // 强制改密提示（密码过期 / 管理员重置后）
    const mustChangePassword =
      this.passwordPolicy.needChange(user);

    return {
      token,
      mustChangePassword,
      passwordExpired: this.passwordPolicy.isExpired(user),
      user: {
        id: Number(user.id),
        username: user.username,
        nickname: user.nickname,
        avatar: user.avatar,
        deptId: user.deptId,
        isAdmin: user.isAdmin === 1,
      },
    };
  }

  /** 失败计数 +1，达阈值则锁定 */
  private async incrFailCount(user: SysUser) {
    try {
      const failCount = (user.failCount ?? 0) + 1;
      const max = this.maxFailCount();
      const patch: any = { failCount };
      if (failCount >= max) {
        patch.lockUntil = new Date(Date.now() + this.lockMinutes() * 60 * 1000);
        patch.failCount = 0;
      }
      await this.userRepo.update(user.id, patch);
    } catch {
      // 计数失败不影响登录主流程
    }
  }

  /** 签发 token，并把原始 token 写进 payload 供黑名单校验 */
  private async issueToken(user: SysUser): Promise<string> {
    const payload = {
      sub: user.id,
      username: user.username,
      nickname: user.nickname,
      isAdmin: user.isAdmin === 1,
    };
    const token = await this.jwt.signAsync(payload);
    const decoded: any = this.jwt.decode(token);
    // 第二次签名仍会套用 JwtModule 的 signOptions.expiresIn；
    // 若把第一次签发的 exp/iat 留在 payload 里，jsonwebtoken 会抛
    // "Bad options.expiresIn option the payload already has an exp property"。
    // 删掉后由库重新按 expiresIn 生成，raw 字段保留供黑名单校验。
    delete decoded.exp;
    delete decoded.iat;
    decoded.raw = token;
    return this.jwt.signAsync(decoded);
  }

  // ---------------------------------------------------------------- 锁定

  private maxFailCount(): number {
    return Number(this.config.get<string>('LOGIN_MAX_FAIL_COUNT', '5'));
  }

  private lockMinutes(): number {
    return Number(this.config.get<string>('LOGIN_LOCK_MINUTES', '15'));
  }

  /** 最近锁定窗口内的失败次数 */
  private async recentFailCount(username: string): Promise<number> {
    const since = new Date(Date.now() - this.lockMinutes() * 60 * 1000);
    const rows = await this.loginLogRepo
      .createQueryBuilder('l')
      .where('l.username = :username', { username })
      .andWhere('l.status = 0')
      .andWhere('l.loginTime > :since', { since })
      .getCount();
    return rows;
  }

  private async assertNotLocked(username: string, ctx: LoginContext) {
    const count = await this.recentFailCount(username);
    if (count >= this.maxFailCount()) {
      await this.writeLoginLog(null, username, ctx, 0, '账号已锁定');
      throw new ForbiddenException(
        `密码错误次数过多，账号已锁定 ${this.lockMinutes()} 分钟，请稍后再试`,
      );
    }
  }

  private async writeLoginLog(
    userId: number | null,
    username: string,
    ctx: LoginContext,
    status: number,
    message: string,
  ) {
    try {
      await this.loginLogRepo.save({
        userId,
        username,
        ip: (ctx.ip || '').slice(0, 50),
        userAgent: (ctx.userAgent || '').slice(0, 500),
        status,
        message: message.slice(0, 255),
      });
    } catch {
      // 日志写入失败不影响登录主流程
    }
  }

  // ---------------------------------------------------------------- 退出

  async logout(token: string, userId: number) {
    if (!token) return;
    try {
      const decoded: any = this.jwt.decode(token);
      const expireAt = decoded?.exp
        ? new Date(decoded.exp * 1000)
        : new Date(Date.now() + 7 * 24 * 3600 * 1000);
      await this.blacklistRepo.save({
        token,
        userId,
        expireAt,
      });
    } catch {
      // token 解析失败时忽略
    }
  }

  /** 退出所有设备：把该用户当前所有 token 拉黑 */
  async logoutAll(userId: number) {
    const now = new Date();
    const expireAt = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
    // 已过期的黑名单记录可以清理掉
    await this.blacklistRepo.delete({ userId, expireAt: LessThanNow() });
    await this.blacklistRepo.save({
      userId,
      token: `__ALL__${userId}_${now.getTime()}`,
      expireAt,
    });
  }

  /** 刷新 token：老 token 拉黑，发一个新的 */
  async refresh(oldToken: string, userId: number) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.status !== 1) throw new ForbiddenException('账号已停用，请联系管理员');

    await this.logout(oldToken, userId);
    return {
      token: await this.issueToken(user),
      expiresIn: this.config.get<string>('JWT_EXPIRES_IN', '7d'),
    };
  }

  // ---------------------------------------------------------------- 改密

  async changePassword(userId: number, oldPassword: string, newPassword: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('用户不存在');

    const matched = await bcrypt.compare(oldPassword, user.password);
    if (!matched) {
      throw new UnauthorizedException('原密码不正确');
    }
    if (oldPassword === newPassword) {
      throw new ForbiddenException('新密码不能与原密码相同');
    }
    // A6：统一走密码策略校验
    this.passwordPolicy.assertStrength(newPassword, user.username);

    await this.userRepo.update(userId, {
      password: await bcrypt.hash(newPassword, 10),
      passwordUpdateTime: new Date(),
      needChangePassword: 0,
    });
  }

  /** 管理员重置他人密码（强制下次登录改密） */
  async resetPassword(userId: number, newPassword: string) {
    await this.passwordPolicy.adminReset(userId, newPassword);
  }
}

/** 内部小工具：构造「小于当前时间」的条件 */
function LessThanNow() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { LessThan } = require('typeorm');
  return LessThan(new Date());
}

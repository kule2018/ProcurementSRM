import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SysUser } from './entities/sys-user.entity';
import { SysLoginLog } from './entities/sys-login-log.entity';
import { SysOperLog } from './entities/sys-oper-log.entity';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 个人中心服务：资料、待办数、最近操作、登录记录。
 */
@Injectable()
export class UserCenterService {
  constructor(
    @InjectRepository(SysUser) private readonly userRepo: Repository<SysUser>,
    @InjectRepository(SysLoginLog) private readonly loginLogRepo: Repository<SysLoginLog>,
    @InjectRepository(SysOperLog) private readonly operLogRepo: Repository<SysOperLog>,
  ) {}

  async getCenter(user: LoginUser) {
    const profile = await this.userRepo.findOne({ where: { id: user.userId } });
    const { password, ...safe } = (profile ?? {}) as any;

    const [todo, recentOps, lastLogin] = await Promise.all([
      this.countTodo(user),
      this.operLogRepo.find({
        where: { userId: user.userId },
        order: { id: 'DESC' },
        take: 10,
      }),
      this.loginLogRepo.findOne({
        where: { userId: user.userId, status: 1 },
        order: { id: 'DESC' },
      }),
    ]);

    return {
      profile: safe,
      todo,
      recentOperations: recentOps,
      lastLogin,
      roles: user.roles,
      permissions: user.permissions,
    };
  }

  async updateProfile(user: LoginUser, body: any) {
    const allowed = ['nickname', 'phone', 'email', 'avatar'] as const;
    const payload: Record<string, any> = {};
    for (const key of allowed) {
      if (body?.[key] !== undefined) {
        payload[key] = body[key];
      }
    }
    if (!Object.keys(payload).length) {
      return this.repoProfile(user.userId);
    }
    await this.userRepo.update(user.userId, payload);
    return this.repoProfile(user.userId);
  }

  async myLoginLogs(user: LoginUser) {
    const rows = await this.loginLogRepo.find({
      where: { userId: user.userId },
      order: { id: 'DESC' },
      take: 20,
    });
    return rows;
  }

  /** 我的待办数量：按角色区分该看什么 */
  private async countTodo(user: LoginUser) {
    const counts: Record<string, number> = {
      myRequests: 0,
      myInquiries: 0,
      myOrders: 0,
      pendingApproval: 0,
      unreadNotification: 0,
    };

    if (user.isAdmin) {
      const [pr, inquiry, order, contract] = await Promise.all([
        this.countBy('srm_purchase_request', 'APPROVING'),
        this.countBy('srm_inquiry', 'QUOTING'),
        this.countBy('srm_purchase_order', 'APPROVING'),
        this.countBy('srm_contract', 'APPROVING'),
      ]);
      counts.pendingApproval = pr + inquiry + order + contract;
    } else {
      const [pr, inquiry, order] = await Promise.all([
        this.countBy('srm_purchase_request', 'APPROVING', 'applicant_id', user.userId),
        this.countBy('srm_inquiry', 'QUOTING', 'buyer_id', user.userId),
        this.countBy('srm_purchase_order', 'APPROVING', 'buyer_id', user.userId),
      ]);
      counts.pendingApproval = pr + inquiry + order;
    }

    return counts;
  }

  private async countBy(
    table: string,
    status: string,
    ownerColumn?: string,
    ownerId?: number,
  ): Promise<number> {
    const qb = this.userRepo.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'cnt')
      .from(table, 't')
      .where('t.status = :status', { status })
      .andWhere('t.deleted IS NULL');
    if (ownerColumn && ownerId) {
      qb.andWhere(`t.${ownerColumn} = :ownerId`, { ownerId });
    }
    const row = await qb.getRawOne();
    return Number(row?.cnt ?? 0);
  }

  private async repoProfile(userId: number) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    const { password, ...safe } = (user ?? {}) as any;
    return safe;
  }
}

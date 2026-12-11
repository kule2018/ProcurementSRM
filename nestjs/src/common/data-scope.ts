import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoginUser } from './current-user.decorator';
import { SysUser } from '../modules/system/entities/sys-user.entity';

/**
 * 数据权限助手。
 *
 * 规则：
 * - 超级管理员不过滤，能看全部
 * - 其余角色只能看自己负责（buyer_id / owner_id / receiver_id）或自己创建的单据
 *
 * 落地约定（各业务模块的字段映射）：
 *   supplier  → buyer_id（负责采购员）
 *   price     → buyer_id
 *   request   → buyer_id + applicant_id
 *   inquiry   → buyer_id
 *   contract  → owner_id
 *   order     → buyer_id
 *   receipt   → receiver_id
 */
@Injectable()
export class DataScopeService {
  constructor(
    @InjectRepository(SysUser)
    private readonly userRepo: Repository<SysUser>,
  ) {}

  /**
   * 生成 QueryBuilder 上的数据权限条件。
   *
   * @param qb 已构造好的 QueryBuilder
   * @param alias 主表别名
   * @param user 当前登录用户
   * @param ownerColumns 负责人类字段列表（如 ['buyer_id']）；命中任一即可见
   * @param creatorColumns 创建人类字段列表（如 ['applicant_id']）
   */
  apply<T extends { where: Function; andWhere: Function }>(
    qb: T,
    alias: string,
    user: LoginUser,
    ownerColumns: string[] = ['buyer_id'],
    creatorColumns: string[] = [],
  ): T {
    if (user.isAdmin) {
      return qb;
    }
    const cols = [...ownerColumns, ...creatorColumns].filter(Boolean);
    if (!cols.length) {
      return qb;
    }
    const clause = cols.map((c) => `${alias}.${c} = :__scope_user`).join(' OR ');
    qb.andWhere(`(${clause})`, { __scope_user: user.userId });
    return qb;
  }

  /**
   * 判断当前用户是否可操作某单据的负责人。
   * 支持多个负责人字段，任一命中即可。
   */
  canOperate(
    user: LoginUser,
    ownerIds: Array<number | null | undefined> = [],
  ): boolean {
    if (user.isAdmin) return true;
    return ownerIds.some((id) => id != null && id === user.userId);
  }

  /**
   * 详情查询的越权兜底：无权访问时返回 false，
   * 调用方应抛 404 而不是 403，避免泄露「该单据存在」这一信息。
   */
  assertVisible(user: LoginUser, ownerIds: Array<number | null | undefined>): boolean {
    return this.canOperate(user, ownerIds);
  }

  /** 供 Service 查询当前用户负责范围内的某条记录（带权限过滤） */
  async scopeQuery<T extends { where: Function; andWhere: Function }>(
    qb: T,
    alias: string,
    user: LoginUser,
    ownerColumns: string[] = ['buyer_id'],
    creatorColumns: string[] = [],
  ): Promise<T> {
    return this.apply(qb, alias, user, ownerColumns, creatorColumns);
  }

  /** 取当前用户 id（供 raw SQL 拼接参数使用） */
  get userId(): number {
    return 0;
  }
}

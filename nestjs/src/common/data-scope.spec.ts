import { DataScopeService } from './data-scope';
import { LoginUser } from './current-user.decorator';

describe('DataScopeService', () => {
  const service = new DataScopeService({} as any);

  const admin: LoginUser = {
    userId: 1,
    username: 'admin',
    nickname: '管理员',
    isAdmin: true,
    roles: ['admin'],
    permissions: ['*'],
  } as any;

  const buyer: LoginUser = {
    userId: 2,
    username: 'buyer01',
    nickname: '张采购',
    isAdmin: false,
    roles: ['buyer'],
    permissions: [],
  } as any;

  /** 构造一个假的 QueryBuilder，记录 andWhere 的调用 */
  function fakeQb() {
    const calls: Array<{ where: string; params: any }> = [];
    return {
      calls,
      andWhere(where: string, params?: any) {
        calls.push({ where, params });
        return this;
      },
      where(where: string, params?: any) {
        calls.push({ where, params });
        return this;
      },
    } as any;
  }

  it('管理员不受任何过滤', () => {
    const qb = fakeQb();
    service.apply(qb, 'o', admin, ['buyer_id']);
    expect(qb.calls).toHaveLength(0);
  });

  it('普通用户按负责采购员过滤', () => {
    const qb = fakeQb();
    service.apply(qb, 'o', buyer, ['buyer_id']);
    expect(qb.calls).toHaveLength(1);
    expect(qb.calls[0].where).toContain('o.buyer_id = :__scope_user');
    expect(qb.calls[0].params.__scope_user).toBe(2);
  });

  it('普通用户按负责字段 + 创建人字段联合过滤', () => {
    const qb = fakeQb();
    service.apply(qb, 'r', buyer, ['buyer_id'], ['applicant_id']);
    expect(qb.calls[0].where).toContain('r.buyer_id');
    expect(qb.calls[0].where).toContain('r.applicant_id');
    expect(qb.calls[0].where).toContain('OR');
  });

  it('canOperate：管理员永远为真', () => {
    expect(service.canOperate(admin, [999])).toBe(true);
    expect(service.canOperate(admin, [null, undefined])).toBe(true);
  });

  it('canOperate：普通用户只能操作自己负责的单据', () => {
    expect(service.canOperate(buyer, [2])).toBe(true);
    expect(service.canOperate(buyer, [3])).toBe(false);
    expect(service.canOperate(buyer, [null])).toBe(false);
  });

  it('canOperate：多负责人字段任一命中即可', () => {
    expect(service.canOperate(buyer, [null, 2, 3])).toBe(true);
  });

  it('无字段配置时不过滤', () => {
    const qb = fakeQb();
    service.apply(qb, 'x', buyer, []);
    expect(qb.calls).toHaveLength(0);
  });
});

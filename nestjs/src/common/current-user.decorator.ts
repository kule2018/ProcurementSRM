import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** 登录用户信息（从 JWT payload 解析而来） */
export interface LoginUser {
  userId: number;
  username: string;
  nickname: string;
  isAdmin: boolean;
  roles: string[];
  permissions: string[];
  deptId: number | null;
  /** 所属租户 id（F1），未绑定租户时为 0（默认租户） */
  tenantId?: number;
  /** 供应商 id：仅供应商门户身份有值（供应商账号与内部员工是两套身份） */
  supplierId?: number;
  /** 供应商名称：仅供应商门户身份有值 */
  supplierName?: string;
}

/** 注入当前登录用户 */
export const CurrentUser = createParamDecorator(
  (data: keyof LoginUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user: LoginUser = request.user;
    return data ? user?.[data] : user;
  },
);

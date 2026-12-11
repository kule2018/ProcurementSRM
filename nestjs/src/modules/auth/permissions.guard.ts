import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY, ROLE_KEY } from '../../common/response';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 权限守卫：校验 @RequirePerm('srm:xxx:list') 与 @RequireRole('admin')。
 * 超级管理员放行全部。
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const perm = this.reflector.getAllAndOverride<string>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const roles = this.reflector.getAllAndOverride<string[]>(ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!perm && (!roles || roles.length === 0)) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: LoginUser = request.user;
    if (!user) {
      throw new ForbiddenException('未登录');
    }
    if (user.isAdmin) {
      return true;
    }

    if (perm && !user.permissions.includes(perm)) {
      throw new ForbiddenException(`无权限访问该功能（需要 ${perm}）`);
    }
    if (roles && roles.length && !roles.some((r) => user.roles.includes(r))) {
      throw new ForbiddenException(`无权限访问该功能（需要角色 ${roles.join('/')}）`);
    }
    return true;
  }
}

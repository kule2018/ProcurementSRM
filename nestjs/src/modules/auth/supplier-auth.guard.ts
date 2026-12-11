import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC_KEY } from '../../common/response';

/**
 * 供应商门户守卫。
 *
 * 与内部员工 JwtAuthGuard 并行：
 * - 校验 token 的 `type` 必须是 'supplier'；
 * - 内部员工的 token 不能访问门户接口，反之亦然。
 */
@Injectable()
export class SupplierAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const auth = request.headers?.authorization;
    if (!auth || !auth.startsWith('Bearer ')) {
      throw new UnauthorizedException('请先登录供应商门户');
    }

    const token = auth.slice(7);
    try {
      const payload = await this.jwt.verifyAsync(token, {
        secret: this.config.get<string>('JWT_SECRET', 'srm-secret'),
      });
      if (payload?.type !== 'supplier') {
        throw new UnauthorizedException('该令牌不属于供应商身份');
      }
      request.user = {
        userId: Number(payload.sub),
        username: payload.username,
        nickname: payload.nickname,
        supplierId: Number(payload.supplierId),
        supplierName: payload.supplierName,
        isAdmin: false,
        roles: ['supplier'],
        permissions: [],
        deptId: null,
      };
      return true;
    } catch (e) {
      if (e instanceof UnauthorizedException) throw e;
      throw new UnauthorizedException('登录已失效，请重新登录');
    }
  }
}

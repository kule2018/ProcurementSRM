import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SysUser } from '../system/entities/sys-user.entity';
import { SysTokenBlacklist } from '../system/entities/sys-token-blacklist.entity';
import { SysUserRole } from '../system/entities/sys-user-role.entity';
import { SysRole } from '../system/entities/sys-role.entity';
import { SysRoleMenu } from '../system/entities/sys-role-menu.entity';
import { SysMenu } from '../system/entities/sys-menu.entity';
import { SrmTenantUser } from '../srm/entities/srm-tenant-user.entity';
import { LoginUser } from '../../common/current-user.decorator';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(SysUser) private readonly userRepo: Repository<SysUser>,
    @InjectRepository(SysTokenBlacklist)
    private readonly blacklistRepo: Repository<SysTokenBlacklist>,
    @InjectRepository(SysUserRole) private readonly userRoleRepo: Repository<SysUserRole>,
    @InjectRepository(SysRole) private readonly roleRepo: Repository<SysRole>,
    @InjectRepository(SysRoleMenu) private readonly roleMenuRepo: Repository<SysRoleMenu>,
    @InjectRepository(SysMenu) private readonly menuRepo: Repository<SysMenu>,
    @InjectRepository(SrmTenantUser)
    private readonly tenantUserRepo: Repository<SrmTenantUser>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'srm-secret'),
    });
  }

  async validate(payload: any): Promise<LoginUser> {
    const user = await this.userRepo.findOne({ where: { id: payload.sub } });
    if (!user) {
      throw new UnauthorizedException('用户不存在或已被禁用');
    }
    if (user.status !== 1) {
      throw new UnauthorizedException('账号已停用，请联系管理员');
    }

    // 黑名单校验：退出登录后 token 立即失效
    const black = await this.blacklistRepo.findOne({
      where: { token: payload.raw ?? '' },
    });
    if (black) {
      throw new UnauthorizedException('登录已失效，请重新登录');
    }

    const userRoles = await this.userRoleRepo.find({
      where: { userId: user.id },
    });
    const roleIds = userRoles.map((r) => r.roleId);
    const roles = roleIds.length
      ? await this.roleRepo.find({ where: { id: In(roleIds) } })
      : [];

    const roleMenus = roleIds.length
      ? await this.roleMenuRepo.find({ where: { roleId: In(roleIds) } })
      : [];
    const menuIds = [...new Set(roleMenus.map((r) => r.menuId))];
    const menus = menuIds.length
      ? await this.menuRepo.find({ where: { id: In(menuIds) } })
      : [];

    // 所属租户（F1）：取用户绑定的默认租户；未绑定则为默认租户 0
    const tenantBinding = await this.tenantUserRepo.findOne({
      where: { userId: user.id },
      order: { isDefault: 'DESC', id: 'ASC' },
    });

    return {
      userId: Number(user.id),
      username: user.username,
      nickname: user.nickname,
      isAdmin: user.isAdmin === 1,
      roles: roles.map((r) => r.code),
      permissions: menus.map((m) => m.permission).filter(Boolean) as string[],
      deptId: user.deptId ? Number(user.deptId) : null,
      tenantId: tenantBinding ? Number(tenantBinding.tenantId) : 0,
    };
  }
}

/** 避免循环依赖，内联导入 */
function In(ids: number[]) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { In: InOperator } = require('typeorm');
  return InOperator(ids);
}

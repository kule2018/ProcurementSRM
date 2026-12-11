import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { PasswordPolicyService } from './password-policy.service';
import { SysUser } from '../system/entities/sys-user.entity';
import { SysTokenBlacklist } from '../system/entities/sys-token-blacklist.entity';
import { SysUserRole } from '../system/entities/sys-user-role.entity';
import { SysRole } from '../system/entities/sys-role.entity';
import { SysRoleMenu } from '../system/entities/sys-role-menu.entity';
import { SysMenu } from '../system/entities/sys-menu.entity';
import { SysLoginLog } from '../system/entities/sys-login-log.entity';
import { SysOperLog } from '../system/entities/sys-oper-log.entity';
import { SrmPasswordResetToken } from '../srm/entities/srm-password-reset-token.entity';
import { SrmTenantUser } from '../srm/entities/srm-tenant-user.entity';
import { SystemModule } from '../system/system.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SysUser,
      SysTokenBlacklist,
      SysUserRole,
      SysRole,
      SysRoleMenu,
      SysMenu,
      SysLoginLog,
      SysOperLog,
      SrmPasswordResetToken,
      SrmTenantUser,
    ]),
    SystemModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'srm-secret'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN', '7d') },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, PasswordPolicyService],
  // 转出 JwtModule：SrmModule 的 SupplierPortalService / SupplierAuthGuard
  // 需要注入 JwtService，复用此处 registerAsync 的同一套密钥与有效期配置
  exports: [AuthService, PasswordPolicyService, JwtModule],
})
export class AuthModule {}

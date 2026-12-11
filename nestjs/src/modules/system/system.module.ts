import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemController } from './system.controller';
import { SystemService } from './system.service';
import { FileService } from './file.service';
import { PortalController } from './portal.controller';
import { TodoService } from './todo.service';
import { UserCenterService } from './user-center.service';
import { NotificationService } from './notification.service';
import { SysUser } from './entities/sys-user.entity';
import { SysRole } from './entities/sys-role.entity';
import { SysMenu } from './entities/sys-menu.entity';
import { SysDept } from './entities/sys-dept.entity';
import { SysUserRole } from './entities/sys-user-role.entity';
import { SysRoleMenu } from './entities/sys-role-menu.entity';
import { SysOperLog } from './entities/sys-oper-log.entity';
import { SysLoginLog } from './entities/sys-login-log.entity';
import { SysConfig } from './entities/sys-config.entity';
import { SrmNotification } from './entities/srm-notification.entity';
import { SrmSupplierEvaluation } from './entities/srm-supplier-evaluation.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SysUser,
      SysRole,
      SysMenu,
      SysDept,
      SysUserRole,
      SysRoleMenu,
      SysOperLog,
      SysLoginLog,
      SysConfig,
      SrmNotification,
      SrmSupplierEvaluation,
    ]),
  ],
  controllers: [SystemController, PortalController],
  providers: [
    SystemService,
    FileService,
    TodoService,
    UserCenterService,
    NotificationService,
  ],
  exports: [
    SystemService,
    FileService,
    TodoService,
    UserCenterService,
    NotificationService,
  ],
})
export class SystemModule {}

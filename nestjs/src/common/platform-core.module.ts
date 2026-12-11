import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SrmTenant } from '../modules/srm/entities/srm-tenant.entity';
import { SrmQueueMessage } from '../modules/srm/entities/srm-queue-message.entity';
import { SrmIdempotency } from '../modules/srm/entities/srm-idempotency.entity';
import { SrmNotification } from '../modules/system/entities/srm-notification.entity';
import { TenantService } from './tenant.service';
import { TenantPatcher } from './tenant.patcher';
import { StorageService } from './storage.service';
import { QueueService } from './queue.service';
import { IdempotencyService } from './idempotency.service';

/**
 * 平台基础模块（F 类底座）。
 *
 * 全局注册，供所有业务模块直接注入使用：
 * - TenantService / TenantPatcher：多租户隔离（F1）
 * - StorageService：对象存储（F3）
 * - QueueService：消息队列（F8）
 * - IdempotencyService：接口幂等（C6）
 */
@Global()
@Module({
  imports: [
    ConfigModule,
    // SrmIdempotency 必须在这里注册，否则 IdempotencyService 拿不到仓储
    TypeOrmModule.forFeature([
      SrmTenant,
      SrmQueueMessage,
      SrmIdempotency,
      SrmNotification,
    ]),
  ],
  providers: [
    TenantService,
    TenantPatcher,
    StorageService,
    QueueService,
    IdempotencyService,
  ],
  exports: [
    TenantService,
    TenantPatcher,
    StorageService,
    QueueService,
    IdempotencyService,
  ],
})
export class PlatformCoreModule {}

import { Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DefaultNamingStrategy, NamingStrategyInterface } from 'typeorm';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './modules/auth/auth.module';
import { SystemModule } from './modules/system/system.module';
import { SrmModule } from './modules/srm/srm.module';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { PermissionsGuard } from './modules/auth/permissions.guard';
import { OperLogInterceptor } from './common/oper-log.interceptor';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';
import { RequestLoggerMiddleware } from './common/request-logger.middleware';
import { TraceMiddleware } from './common/trace.middleware';
import { RateLimitGuard } from './common/rate-limit.guard';
import { PlatformCoreModule } from './common/platform-core.module';
import { TenantSubscriber } from './common/tenant.subscriber';
import { TenantInterceptor } from './common/tenant.interceptor';
import { HealthController } from './common/health.controller';
import { MetricsController } from './common/metrics.controller';
import { SysOperLog } from './modules/system/entities/sys-oper-log.entity';

/**
 * 数据库列统一为 snake_case，实体属性多为 camelCase。
 * 显式声明了 name 的列直接沿用；其余自动转换，
 * 避免每个实体逐个补 name（如 userId -> user_id）。
 */
class SnakeNamingStrategy extends DefaultNamingStrategy implements NamingStrategyInterface {
  columnName(propertyName: string, customName: string, embeddedPrefixes: string[]): string {
    if (customName) return customName;
    const snake = propertyName.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
    return embeddedPrefixes.concat(snake).join('_');
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '.env.local'] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get<string>('DB_HOST', '127.0.0.1'),
        port: Number(config.get<string>('DB_PORT', '3306')),
        username: config.get<string>('DB_USER', 'root'),
        password: config.get<string>('DB_PASSWORD', '123456'),
        database: config.get<string>('DB_DATABASE', 'srm'),
        charset: 'utf8mb4',
        timezone: 'Asia/Shanghai',
        synchronize: false,
        // 实体分散在各业务模块的 TypeOrmModule.forFeature 中注册，
        // 必须由 Nest 自动收集进 DataSource；设为 false 会导致
        // "No metadata for SysUser was found"（登录 500）。
        autoLoadEntities: true,
        namingStrategy: new SnakeNamingStrategy(),
        // 多租户写入时自动填充 tenant_id（F1）
        subscribers: [TenantSubscriber],
        logging: config.get<string>('DB_LOGGING', 'false') === 'true',
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),
    // 定时调度（A5）：资质到期预警、合同到期、订单超期、审批催办、询价自动截止
    ScheduleModule.forRoot(),
    // 平台底座（F 类）：多租户、对象存储、消息队列、幂等
    PlatformCoreModule,
    AuthModule,
    SystemModule,
    SrmModule,
    // 审计日志拦截器在 AppModule 注册，需要自己能注入 SysOperLog 仓储
    TypeOrmModule.forFeature([SysOperLog]),
  ],
  controllers: [HealthController, MetricsController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // 接口限流与防重放（F2）：在鉴权之后执行，避免未认证请求占用额度
    { provide: APP_GUARD, useClass: RateLimitGuard },
    // 操作审计日志：只记录标了 @OperLog 的接口
    { provide: APP_INTERCEPTOR, useClass: OperLogInterceptor },
    // 幂等保护（C6）：带 Idempotency-Key 的写请求只执行一次
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    // 多租户上下文解析（F1）：必须在鉴权之后执行，才能拿到 req.user 判断管理员
    { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggerMiddleware, TraceMiddleware)
      .exclude(
        { path: 'health', method: RequestMethod.GET },
        { path: 'api-docs', method: RequestMethod.ALL },
      )
      .forRoutes('*');
  }
}

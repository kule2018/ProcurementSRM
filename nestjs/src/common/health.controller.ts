import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ApiResult, Public } from './response';

const startedAt = Date.now();

/**
 * 健康检查：供 Docker healthcheck / 负载均衡探活使用。
 *
 * - /health      存活探针（不查库，永远快）
 * - /health/ready 就绪探针（校验数据库连通性）
 */
@ApiTags('运维')
@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Public()
  @Get()
  @ApiOperation({ summary: '存活探针' })
  async live() {
    return ApiResult.ok({
      status: 'UP',
      service: 'srm-nestjs',
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    });
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: '就绪探针（含数据库连通性）' })
  async ready() {
    let db = 'UP';
    try {
      await this.dataSource.query('SELECT 1');
    } catch (e) {
      db = 'DOWN';
    }
    const healthy = db === 'UP';
    return ApiResult.ok(
      {
        status: healthy ? 'UP' : 'DOWN',
        database: db,
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        timestamp: new Date().toISOString(),
      },
      healthy ? '服务就绪' : '数据库不可用',
    );
  }
}

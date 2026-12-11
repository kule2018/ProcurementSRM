import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ApiResult, Public } from './response';

const startedAt = Date.now();

/**
 * 监控指标端点（Prometheus 文本格式）。
 *
 * 暴露三个基础指标供 Prometheus 抓取：
 * - srm_uptime_seconds        进程运行时长
 * - srm_db_up                数据库连通性（1/0）
 * - srm_http_requests_total  请求计数（按状态码）
 *
 * 配套告警规则见 ops/prometheus/alerts.yml
 */
@ApiTags('运维')
@Controller('metrics')
export class MetricsController {
  /** 请求计数：状态码 → 次数 */
  private static readonly counters = new Map<string, number>();

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** 由 RequestLoggerMiddleware 调用，累加计数 */
  static count(status: number) {
    const key = String(status);
    MetricsController.counters.set(
      key,
      (MetricsController.counters.get(key) ?? 0) + 1,
    );
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Prometheus 指标' })
  async metrics() {
    let dbUp = 0;
    try {
      await this.dataSource.query('SELECT 1');
      dbUp = 1;
    } catch {
      dbUp = 0;
    }

    const lines: string[] = [];
    lines.push('# HELP srm_uptime_seconds 进程运行时长（秒）');
    lines.push('# TYPE srm_uptime_seconds gauge');
    lines.push(`srm_uptime_seconds ${(Date.now() - startedAt) / 1000}`);

    lines.push('# HELP srm_db_up 数据库连通性（1 可用 / 0 不可用）');
    lines.push('# TYPE srm_db_up gauge');
    lines.push(`srm_db_up ${dbUp}`);

    lines.push('# HELP srm_http_requests_total HTTP 请求总数（按状态码）');
    lines.push('# TYPE srm_http_requests_total counter');
    if (MetricsController.counters.size === 0) {
      lines.push('srm_http_requests_total{status="200"} 0');
    } else {
      for (const [status, count] of MetricsController.counters) {
        lines.push(`srm_http_requests_total{status="${status}"} ${count}`);
      }
    }

    return lines.join('\n') + '\n';
  }

  @Public()
  @Get('json')
  @ApiOperation({ summary: '监控指标（JSON 格式，便于简单看板）' })
  async metricsJson() {
    let dbUp = false;
    try {
      await this.dataSource.query('SELECT 1');
      dbUp = true;
    } catch {
      dbUp = false;
    }
    const counters: Record<string, number> = {};
    for (const [k, v] of MetricsController.counters) counters[k] = v;

    return ApiResult.ok({
      service: 'srm-nestjs',
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      databaseUp: dbUp,
      requestCounters: counters,
      timestamp: new Date().toISOString(),
    });
  }
}

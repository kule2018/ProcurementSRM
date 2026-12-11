import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { ApiResult, RequirePerm } from '../../common/response';

/** 高级分析接口（支出 / 供应商记分卡 / 预算执行）。 */
@ApiTags('高级分析')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('spend/monthly')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '近 N 月支出趋势（订单金额 / 实收金额）' })
  async spendByMonth(@Query('months') months = 12) {
    return ApiResult.ok(await this.analyticsService.spendByMonth(Number(months)));
  }

  @Get('spend/category')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '按品类统计收货支出' })
  async spendByCategory(
    @Query('months') months = 12,
    @Query('limit') limit = 10,
  ) {
    return ApiResult.ok(
      await this.analyticsService.spendByCategory(Number(months), Number(limit)),
    );
  }

  @Get('supplier-scorecard')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '供应商记分卡（得分 / 排名 / 质量风险）' })
  async supplierScorecard(@Query('limit') limit = 10) {
    return ApiResult.ok(await this.analyticsService.supplierScorecard(Number(limit)));
  }

  @Get('budget-execution')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '年度预算执行情况' })
  async budgetExecution(@Query('year') year?: number) {
    return ApiResult.ok(await this.analyticsService.budgetExecution(year ? Number(year) : undefined));
  }
}

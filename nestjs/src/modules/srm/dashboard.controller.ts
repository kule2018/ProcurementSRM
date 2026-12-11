import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

@ApiTags('采购看板')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '看板全量数据（指标/状态分布/中标排名/趋势/物料 Top）' })
  async dashboard(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.dashboardService.dashboard(user));
  }

  @Get('summary')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '核心指标卡' })
  async summary(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.dashboardService.summary(user));
  }

  @Get('status-distribution')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '单据状态分布' })
  async statusDistribution() {
    return ApiResult.ok(await this.dashboardService.statusDistribution());
  }

  @Get('supplier-ranking')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '供应商中标排名' })
  async supplierRanking(@Query('limit') limit = 10) {
    return ApiResult.ok(await this.dashboardService.supplierRanking(Number(limit)));
  }

  @Get('order-trend')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '近 N 月订单金额趋势' })
  async orderTrend(@Query('months') months = 6) {
    return ApiResult.ok(await this.dashboardService.orderTrend(Number(months)));
  }

  @Get('top-materials')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '物料采购金额 Top N' })
  async topMaterials(@Query('limit') limit = 10) {
    return ApiResult.ok(await this.dashboardService.topMaterials(Number(limit)));
  }
}

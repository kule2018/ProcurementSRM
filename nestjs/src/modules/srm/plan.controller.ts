import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlanService } from './plan.service';
import { SavingService } from './saving.service';
import { PriceRuleService } from './price-rule.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';

/**
 * 采购计划 / 预算 / 成本节约 / 价格规则（B4 / B6 / C7）。
 */
@ApiTags('计划与预算')
@Controller('plan')
export class PlanController {
  constructor(
    private readonly planService: PlanService,
    private readonly savingService: SavingService,
    private readonly priceRuleService: PriceRuleService,
  ) {}

  // ---------------- 采购计划 ----------------

  @Get('page')
  @RequirePerm('srm:plan:list')
  @ApiOperation({ summary: '采购计划分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.planService.planPage(query));
  }

  @Get(':id')
  @RequirePerm('srm:plan:list')
  @ApiOperation({ summary: '采购计划详情' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.planService.planDetail(id));
  }

  @Post()
  @RequirePerm('srm:plan:add')
  @ApiOperation({ summary: '新建采购计划' })
  @OperLog('计划预算', '新建采购计划')
  async create(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.planService.createPlan(body, user));
  }

  @Put(':id')
  @RequirePerm('srm:plan:edit')
  @ApiOperation({ summary: '修改采购计划' })
  @OperLog('计划预算', '修改采购计划')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.planService.updatePlan(id, body));
  }

  @Delete(':id')
  @RequirePerm('srm:plan:remove')
  @ApiOperation({ summary: '删除采购计划' })
  @OperLog('计划预算', '删除采购计划')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.planService.removePlan(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post(':id/submit')
  @RequirePerm('srm:plan:submit')
  @ApiOperation({ summary: '提交采购计划审批' })
  @OperLog('计划预算', '提交采购计划审批')
  async submit(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.planService.submitPlan(id, user));
  }

  @Post(':id/approve')
  @RequirePerm('srm:plan:approve')
  @ApiOperation({ summary: '采购计划审批' })
  @OperLog('计划预算', '审批采购计划')
  async approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.planService.approvePlan(id, user, body?.approved !== false, body?.remark),
    );
  }

  // ---------------- 预算 ----------------

  @Get('budget/page')
  @RequirePerm('srm:budget:list')
  @ApiOperation({ summary: '预算分页列表' })
  async budgetPage(@Query() query: any) {
    return ApiResult.ok(await this.planService.budgetPage(query));
  }

  @Get('budget/overview')
  @RequirePerm('srm:budget:list')
  @ApiOperation({ summary: '预算执行概览' })
  async budgetOverview(@Query() query: any) {
    return ApiResult.ok(await this.planService.budgetOverview(query));
  }

  @Post('budget')
  @RequirePerm('srm:budget:add')
  @ApiOperation({ summary: '新建预算' })
  @OperLog('计划预算', '新建预算')
  async createBudget(@Body() body: any) {
    return ApiResult.ok(await this.planService.createBudget(body));
  }

  @Post('budget/:id/approve')
  @RequirePerm('srm:budget:approve')
  @ApiOperation({ summary: '预算审批' })
  @OperLog('计划预算', '审批预算')
  async approveBudget(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.planService.approveBudget(id, user, body?.approved !== false),
    );
  }

  // ---------------- 成本节约 ----------------

  @Get('saving/overview')
  @RequirePerm('srm:saving:view')
  @ApiOperation({ summary: '成本节约总览' })
  async savingOverview(@Query() query: any) {
    return ApiResult.ok(await this.savingService.overview(query));
  }

  @Get('saving/by-material')
  @RequirePerm('srm:saving:view')
  @ApiOperation({ summary: '按物料统计节约' })
  async savingByMaterial(@Query() query: any) {
    return ApiResult.ok(await this.savingService.byMaterial(query));
  }

  @Get('saving/by-supplier')
  @RequirePerm('srm:saving:view')
  @ApiOperation({ summary: '按供应商统计节约' })
  async savingBySupplier(@Query() query: any) {
    return ApiResult.ok(await this.savingService.bySupplier(query));
  }

  @Get('saving/trend')
  @RequirePerm('srm:saving:view')
  @ApiOperation({ summary: '节约趋势（按月）' })
  async savingTrend(@Query() query: any) {
    return ApiResult.ok(await this.savingService.trend(query));
  }

  @Get('saving/by-order')
  @RequirePerm('srm:saving:view')
  @ApiOperation({ summary: '按订单统计节约（对比协议价）' })
  async savingByOrder(@Query() query: any) {
    return ApiResult.ok(await this.savingService.orderSaving(query));
  }

  // ---------------- 价格规则 ----------------

  @Get('price-rule/page')
  @RequirePerm('srm:pricerule:list')
  @ApiOperation({ summary: '价格校验规则列表' })
  async priceRulePage(@Query() query: any) {
    return ApiResult.ok(await this.priceRuleService.listRules(query));
  }

  @Post('price-rule')
  @RequirePerm('srm:pricerule:edit')
  @ApiOperation({ summary: '新增价格校验规则' })
  @OperLog('计划预算', '新增价格校验规则')
  async createPriceRule(@Body() body: any) {
    return ApiResult.ok(await this.priceRuleService.saveRule(body));
  }

  @Put('price-rule/:id')
  @RequirePerm('srm:pricerule:edit')
  @ApiOperation({ summary: '修改价格校验规则' })
  @OperLog('计划预算', '修改价格校验规则')
  async updatePriceRule(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.priceRuleService.saveRule({ ...body, id }));
  }

  @Delete('price-rule/:id')
  @RequirePerm('srm:pricerule:edit')
  @ApiOperation({ summary: '删除价格校验规则' })
  @OperLog('计划预算', '删除价格校验规则')
  async removePriceRule(@Param('id', ParseIntPipe) id: number) {
    await this.priceRuleService.removeRule(id);
    return ApiResult.ok(null, '删除成功');
  }
}

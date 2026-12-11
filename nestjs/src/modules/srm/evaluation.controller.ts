import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { EvaluationService } from './evaluation.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';

@ApiTags('供应商绩效')
@Controller('evaluation')
export class EvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  @Get('page')
  @RequirePerm('srm:evaluation:list')
  @ApiOperation({ summary: '绩效评估记录分页' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.evaluationService.page(query));
  }

  @Get('overview')
  @RequirePerm('srm:evaluation:list')
  @ApiOperation({ summary: '供应商绩效总览（最新得分与等级）' })
  async overview(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.evaluationService.overview(user));
  }

  @Get('expiring')
  @RequirePerm('srm:evaluation:list')
  @ApiOperation({ summary: '合格评定到期提醒（默认 30 天内）' })
  async expiring(@Query('days') days = 30, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.evaluationService.expiring(Number(days), user));
  }

  @Get('grade-distribution')
  @RequirePerm('srm:evaluation:list')
  @ApiOperation({ summary: '绩效等级分布' })
  async gradeDistribution() {
    return ApiResult.ok(await this.evaluationService.gradeDistribution());
  }

  @Post()
  @RequirePerm('srm:evaluation:add')
  @OperLog('供应商绩效', '录入绩效评估')
  @ApiOperation({ summary: '录入绩效评估' })
  async create(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.evaluationService.create(body, user));
  }

  @Delete(':id')
  @RequirePerm('srm:evaluation:remove')
  @OperLog('供应商绩效', '删除绩效评估')
  @ApiOperation({ summary: '删除绩效评估' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.evaluationService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }
}

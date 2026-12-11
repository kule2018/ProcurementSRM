import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupplierRiskService } from './supplier-risk.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../../common/current-user.decorator';

/**
 * 供应商合规风控：资质到期扫描、风险复审/拉黑、拉黑申辩复核。
 */
@ApiTags('供应商合规风控')
@Controller('supplier-risk')
export class SupplierRiskController {
  constructor(private readonly riskService: SupplierRiskService) {}

  @Get('page')
  @RequirePerm('srm:supplier:risk:list')
  @ApiOperation({ summary: '供应商风险分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.riskService.page(query));
  }

  @Get('appeals/page')
  @RequirePerm('srm:supplier:risk:list')
  @ApiOperation({ summary: '拉黑申辩分页列表' })
  async appealPage(@Query() query: any) {
    return ApiResult.ok(await this.riskService.appealPage(query));
  }

  @Post('scan')
  @RequirePerm('srm:supplier:risk:scan')
  @ApiOperation({ summary: '扫描 30 天内到期资质并生成风险' })
  @OperLog('供应商合规风控', '扫描资质到期风险')
  async scan(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.riskService.scanQualificationExpiring(user));
  }

  @Post('appeal/:id/review')
  @RequirePerm('srm:supplier:risk:appeal:review')
  @ApiOperation({ summary: '复核拉黑申辩' })
  @OperLog('供应商合规风控', '复核拉黑申辩')
  async reviewAppeal(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; status?: string; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.riskService.reviewAppeal(id, user, body));
  }

  @Get(':id')
  @RequirePerm('srm:supplier:risk:list')
  @ApiOperation({ summary: '供应商风险详情（含申辩记录）' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.riskService.detail(id));
  }

  @Post(':id/review')
  @RequirePerm('srm:supplier:risk:review')
  @ApiOperation({ summary: '风险复审（复核通过/豁免/拉黑）' })
  @OperLog('供应商合规风控', '风险复审')
  async review(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status?: string; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.riskService.review(id, user, body));
  }

  @Post(':id/appeal')
  @RequirePerm('srm:supplier:risk:appeal')
  @ApiOperation({ summary: '提交拉黑申辩' })
  @OperLog('供应商合规风控', '提交拉黑申辩')
  async appeal(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.riskService.appeal(id, user, body));
  }
}

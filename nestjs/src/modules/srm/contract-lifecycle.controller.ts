import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContractLifecycleService } from './contract-lifecycle.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';

/** 合同签章归档与履约预警。 */
@ApiTags('合同履约预警')
@Controller('contract-lifecycle')
export class ContractLifecycleController {
  constructor(private readonly lifecycleService: ContractLifecycleService) {}

  @Post('signature')
  @RequirePerm('srm:contract:signature:add')
  @ApiOperation({ summary: '登记合同签章记录' })
  @OperLog('合同履约', '登记签章')
  async recordSignature(@Body() body: any) {
    return ApiResult.ok(await this.lifecycleService.recordSignature(body));
  }

  @Get('signature/page')
  @RequirePerm('srm:contract:signature:list')
  @ApiOperation({ summary: '签章记录分页列表' })
  async signaturePage(@Query() query: any) {
    return ApiResult.ok(await this.lifecycleService.signaturePage(query));
  }

  @Post(':id/archive')
  @RequirePerm('srm:contract:signature:archive')
  @ApiOperation({ summary: '合同签章归档' })
  @OperLog('合同履约', '签章归档')
  async archive(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.lifecycleService.archive(id, body));
  }

  @Get('expiring')
  @RequirePerm('srm:contract:risk:view')
  @ApiOperation({ summary: '即将到期合同预警' })
  async expiring(@Query() query: any) {
    return ApiResult.ok(await this.lifecycleService.expiring(query));
  }

  @Get('risk')
  @RequirePerm('srm:contract:risk:view')
  @ApiOperation({ summary: '履约风险（长期未开票 / 超合同额付款）' })
  async risk(@Query() query: any) {
    return ApiResult.ok(await this.lifecycleService.risk(query));
  }
}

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
import { AsnService } from './asn.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/** 发货通知 ASN 与物流跟踪 */
@ApiTags('发货通知与物流跟踪')
@Controller('asn')
export class AsnController {
  constructor(private readonly asnService: AsnService) {}

  @Post()
  @RequirePerm('srm:asn:add')
  @ApiOperation({ summary: '创建发货通知单' })
  @OperLog('发货通知', '创建发货通知单')
  async create(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.asnService.create(body, user));
  }

  @Post(':id/ship')
  @RequirePerm('srm:asn:ship')
  @ApiOperation({ summary: '发货登记（承运商/运单号/发货时间）' })
  @OperLog('发货通知', '发货登记')
  async ship(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.asnService.ship(id, body, user));
  }

  @Post(':id/arrive')
  @RequirePerm('srm:asn:arrive')
  @ApiOperation({ summary: '到货确认' })
  @OperLog('发货通知', '到货确认')
  async arrive(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.asnService.arrive(id, body, user));
  }

  @Post(':id/cancel')
  @RequirePerm('srm:asn:cancel')
  @ApiOperation({ summary: '取消发货通知单' })
  @OperLog('发货通知', '取消发货通知单')
  async cancel(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.asnService.cancel(id, body, user));
  }

  @Get('page')
  @RequirePerm('srm:asn:list')
  @ApiOperation({ summary: '发货通知单分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.asnService.page(query));
  }

  @Get(':id')
  @RequirePerm('srm:asn:list')
  @ApiOperation({ summary: '发货通知单详情（含物流跟踪）' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.asnService.detail(id));
  }
}

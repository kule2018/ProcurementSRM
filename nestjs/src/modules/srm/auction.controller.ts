import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuctionService } from './auction.service';
import { ChangeService } from './change.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';

/**
 * 招标竞价与多轮报价（B7）、单据变更单（B8）。
 */
@ApiTags('竞价与变更')
@Controller('auction')
export class AuctionController {
  constructor(
    private readonly auctionService: AuctionService,
    private readonly changeService: ChangeService,
  ) {}

  // ---------------- 多轮报价 ----------------

  @Get('round/list')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '询价的报价轮次列表' })
  async roundList(@Query('inquiryId', ParseIntPipe) inquiryId: number) {
    return ApiResult.ok(await this.auctionService.roundList(inquiryId));
  }

  @Get('round/comparison')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '各轮报价对比' })
  async roundComparison(@Query('inquiryId', ParseIntPipe) inquiryId: number) {
    return ApiResult.ok(await this.auctionService.roundComparison(inquiryId));
  }

  @Post('round/open')
  @RequirePerm('srm:inquiry:publish')
  @ApiOperation({ summary: '开启下一轮报价' })
  @OperLog('采购寻源', '开启新一轮报价')
  async openNextRound(
    @Body() body: { inquiryId: number; roundName?: string; deadline?: string; minQuotes?: number },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.auctionService.openNextRound(body.inquiryId, body, user));
  }

  @Post('round/:id/close')
  @RequirePerm('srm:inquiry:close')
  @ApiOperation({ summary: '截止某轮报价' })
  @OperLog('采购寻源', '截止报价轮次')
  async closeRound(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.auctionService.closeRound(id));
  }

  // ---------------- 竞价活动 ----------------

  @Get('page')
  @RequirePerm('srm:auction:list')
  @ApiOperation({ summary: '竞价活动分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.auctionService.auctionPage(query));
  }

  @Get(':id')
  @RequirePerm('srm:auction:list')
  @ApiOperation({ summary: '竞价活动详情（含出价记录）' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.auctionService.auctionDetail(id));
  }

  @Post()
  @RequirePerm('srm:auction:add')
  @ApiOperation({ summary: '创建竞价活动' })
  @OperLog('采购寻源', '创建竞价活动')
  async create(@Body() body: any) {
    return ApiResult.ok(await this.auctionService.createAuction(body));
  }

  @Post(':id/start')
  @RequirePerm('srm:auction:manage')
  @ApiOperation({ summary: '开始竞价' })
  @OperLog('采购寻源', '开始竞价')
  async start(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.auctionService.startAuction(id));
  }

  @Post(':id/bid')
  @RequirePerm('srm:auction:bid')
  @ApiOperation({ summary: '出价' })
  @OperLog('采购寻源', '竞价出价')
  async bid(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { price: number; quantity?: number; supplierId: number },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.auctionService.bid(id, body, user));
  }

  @Post(':id/finish')
  @RequirePerm('srm:auction:manage')
  @ApiOperation({ summary: '结束竞价并确定中标人' })
  @OperLog('采购寻源', '结束竞价')
  async finish(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.auctionService.finishAuction(id));
  }

  @Post(':id/cancel')
  @RequirePerm('srm:auction:manage')
  @ApiOperation({ summary: '取消竞价' })
  @OperLog('采购寻源', '取消竞价')
  async cancel(@Param('id', ParseIntPipe) id: number, @Body() body: { reason?: string }) {
    return ApiResult.ok(await this.auctionService.cancelAuction(id, body?.reason));
  }

  // ---------------- 合同变更 ----------------

  @Get('change/contract/page')
  @RequirePerm('srm:change:list')
  @ApiOperation({ summary: '合同变更单分页列表' })
  async contractChangePage(@Query() query: any) {
    return ApiResult.ok(await this.changeService.contractChangePage(query));
  }

  @Get('change/contract/:id')
  @RequirePerm('srm:change:list')
  @ApiOperation({ summary: '合同变更单详情' })
  async contractChangeDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.changeService.contractChangeDetail(id));
  }

  @Post('change/contract')
  @RequirePerm('srm:change:add')
  @ApiOperation({ summary: '发起合同变更' })
  @OperLog('履约交付', '发起合同变更')
  async createContractChange(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.changeService.createContractChange(body, user));
  }

  @Post('change/contract/:id/submit')
  @RequirePerm('srm:change:submit')
  @ApiOperation({ summary: '提交合同变更审批' })
  @OperLog('履约交付', '提交合同变更审批')
  async submitContractChange(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.changeService.submitContractChange(id, user));
  }

  @Post('change/contract/:id/approve')
  @RequirePerm('srm:change:approve')
  @ApiOperation({ summary: '合同变更审批（通过即生效）' })
  @OperLog('履约交付', '审批合同变更')
  async approveContractChange(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.changeService.approveContractChange(
        id,
        user,
        body?.approved !== false,
        body?.remark,
      ),
    );
  }

  // ---------------- 订单变更 ----------------

  @Get('change/order/page')
  @RequirePerm('srm:change:list')
  @ApiOperation({ summary: '订单变更单分页列表' })
  async orderChangePage(@Query() query: any) {
    return ApiResult.ok(await this.changeService.orderChangePage(query));
  }

  @Get('change/order/:id')
  @RequirePerm('srm:change:list')
  @ApiOperation({ summary: '订单变更单详情' })
  async orderChangeDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.changeService.orderChangeDetail(id));
  }

  @Post('change/order')
  @RequirePerm('srm:change:add')
  @ApiOperation({ summary: '发起订单变更' })
  @OperLog('履约交付', '发起订单变更')
  async createOrderChange(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.changeService.createOrderChange(body, user));
  }

  @Post('change/order/:id/submit')
  @RequirePerm('srm:change:submit')
  @ApiOperation({ summary: '提交订单变更审批' })
  @OperLog('履约交付', '提交订单变更审批')
  async submitOrderChange(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.changeService.submitOrderChange(id, user));
  }

  @Post('change/order/:id/approve')
  @RequirePerm('srm:change:approve')
  @ApiOperation({ summary: '订单变更审批（通过即生效）' })
  @OperLog('履约交付', '审批订单变更')
  async approveOrderChange(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.changeService.approveOrderChange(
        id,
        user,
        body?.approved !== false,
        body?.remark,
      ),
    );
  }
}

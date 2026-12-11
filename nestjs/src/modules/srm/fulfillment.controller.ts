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
import { ContractService } from './contract.service';
import { OrderService } from './order.service';
import { ReceiptService } from './receipt.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';
import { Response } from 'express';
import { Res } from '@nestjs/common';
import { assertBatchIds, normalizeIds } from '../../common/batch';

@ApiTags('履约交付')
@Controller('fulfillment')
export class FulfillmentController {
  constructor(
    private readonly contractService: ContractService,
    private readonly orderService: OrderService,
    private readonly receiptService: ReceiptService,
  ) {}

  // ---------------- 合同 ----------------

  @Get('contract/page')
  @RequirePerm('srm:contract:list')
  @ApiOperation({ summary: '合同分页列表' })
  async contractPage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.contractService.page(query, user));
  }

  @Get('contract/export')
  @RequirePerm('srm:contract:list')
  @ApiOperation({ summary: '导出合同台账 Excel' })
  async exportContract(@Query() query: any, @CurrentUser() user: LoginUser, @Res() res: Response) {
    const buffer = await this.contractService.exportExcel(
      { ...query, ids: normalizeIds(query?.ids) },
      user,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="contracts_${Date.now()}.xlsx"`,
    );
    res.end(Buffer.from(buffer));
  }

  @Get('contract/:id')
  @RequirePerm('srm:contract:list')
  @ApiOperation({ summary: '合同详情' })
  async contractDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.contractService.detail(id, user));
  }

  @Post('contract')
  @RequirePerm('srm:contract:add')
  @ApiOperation({ summary: '手工新建合同' })
  @OperLog('履约交付', '新建合同')
  async createContract(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.contractService.create(body, user));
  }

  @Post('contract/from-inquiry/:inquiryId')
  @RequirePerm('srm:contract:add')
  @ApiOperation({ summary: '由已定标询价一键生成合同草稿' })
  @OperLog('履约交付', '由定标询价生成合同')
  async createFromInquiry(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.contractService.createFromInquiry(inquiryId, body, user));
  }

  @Put('contract/:id')
  @RequirePerm('srm:contract:edit')
  @ApiOperation({ summary: '修改合同' })
  @OperLog('履约交付', '修改合同')
  async updateContract(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.contractService.update(id, body));
  }

  @Delete('contract/:id')
  @RequirePerm('srm:contract:remove')
  @ApiOperation({ summary: '删除合同' })
  @OperLog('履约交付', '删除合同')
  async removeContract(@Param('id', ParseIntPipe) id: number) {
    await this.contractService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('contract/:id/submit')
  @RequirePerm('srm:contract:submit')
  @ApiOperation({ summary: '提交审批（草稿→审批中）' })
  @OperLog('履约交付', '提交合同审批')
  async submitContract(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.contractService.submit(id, user));
  }

  @Post('contract/:id/approve')
  @RequirePerm('srm:contract:approve')
  @ApiOperation({ summary: '审批通过（审批中→待签署）' })
  @OperLog('履约交付', '审批通过合同')
  async approveContract(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.contractService.approve(id, user));
  }

  @Post('contract/:id/sign')
  @RequirePerm('srm:contract:sign')
  @ApiOperation({ summary: '签署生效（待签署→已生效）' })
  @OperLog('履约交付', '合同签署生效')
  async signContract(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.contractService.sign(id, body));
  }

  @Post('contract/:id/terminate')
  @RequirePerm('srm:contract:terminate')
  @ApiOperation({ summary: '终止合同' })
  @OperLog('履约交付', '终止合同')
  async terminateContract(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    return ApiResult.ok(await this.contractService.terminate(id, body?.reason));
  }

  @Post('contract/:id/void')
  @RequirePerm('srm:contract:void')
  @ApiOperation({ summary: '作废合同' })
  @OperLog('履约交付', '作废合同')
  async voidContract(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    return ApiResult.ok(await this.contractService.void(id, body?.reason));
  }

  @Post('contract/:id/file')
  @RequirePerm('srm:contract:edit')
  @ApiOperation({ summary: '上传合同文本附件' })
  @OperLog('履约交付', '上传合同附件')
  async addContractFile(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.contractService.addFile(id, body));
  }

  @Delete('contract/file/:fileId')
  @RequirePerm('srm:contract:edit')
  @ApiOperation({ summary: '删除合同附件' })
  @OperLog('履约交付', '删除合同附件')
  async removeContractFile(@Param('fileId', ParseIntPipe) fileId: number) {
    await this.contractService.removeFile(fileId);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('contract/batch/submit')
  @RequirePerm('srm:contract:submit')
  @ApiOperation({ summary: '批量提交合同审批' })
  @OperLog('履约交付', '批量提交合同审批')
  async batchSubmitContract(@Body() body: any, @CurrentUser() user: LoginUser) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.contractService.batchSubmit(ids, user));
  }

  @Post('contract/batch/approve')
  @RequirePerm('srm:contract:approve')
  @ApiOperation({ summary: '批量审批通过合同' })
  @OperLog('履约交付', '批量审批合同')
  async batchApproveContract(@Body() body: any, @CurrentUser() user: LoginUser) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.contractService.batchApprove(ids, user));
  }

  @Post('contract/batch/sign')
  @RequirePerm('srm:contract:sign')
  @ApiOperation({ summary: '批量签署合同生效' })
  @OperLog('履约交付', '批量签署合同')
  async batchSignContract(@Body() body: { ids?: number[]; signDate?: string }) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.contractService.batchSign(ids, body));
  }

  // ---------------- 订单 ----------------

  @Get('order/page')
  @RequirePerm('srm:order:list')
  @ApiOperation({ summary: '订单分页列表' })
  async orderPage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.orderService.page(query, user));
  }

  @Get('order/export')
  @RequirePerm('srm:order:list')
  @ApiOperation({ summary: '导出采购订单台账 Excel' })
  async exportOrder(@Query() query: any, @CurrentUser() user: LoginUser, @Res() res: Response) {
    const buffer = await this.orderService.exportExcel(
      { ...query, ids: normalizeIds(query?.ids) },
      user,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="orders_${Date.now()}.xlsx"`,
    );
    res.end(Buffer.from(buffer));
  }

  @Get('order/:id')
  @RequirePerm('srm:order:list')
  @ApiOperation({ summary: '订单详情' })
  async orderDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.orderService.detail(id, user));
  }

  @Post('order')
  @RequirePerm('srm:order:add')
  @ApiOperation({ summary: '手工新建订单' })
  @OperLog('履约交付', '新建采购订单')
  async createOrder(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.orderService.create(body, user));
  }

  @Post('order/from-inquiry/:inquiryId')
  @RequirePerm('srm:order:add')
  @ApiOperation({ summary: '由已定标询价一键转订单草稿' })
  @OperLog('履约交付', '由定标询价生成订单')
  async createOrderFromInquiry(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.orderService.createFromInquiry(inquiryId, body, user));
  }

  @Put('order/:id')
  @RequirePerm('srm:order:edit')
  @ApiOperation({ summary: '修改订单' })
  @OperLog('履约交付', '修改采购订单')
  async updateOrder(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.orderService.update(id, body));
  }

  @Delete('order/:id')
  @RequirePerm('srm:order:remove')
  @ApiOperation({ summary: '删除订单' })
  @OperLog('履约交付', '删除采购订单')
  async removeOrder(@Param('id', ParseIntPipe) id: number) {
    await this.orderService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('order/:id/submit')
  @RequirePerm('srm:order:submit')
  @ApiOperation({ summary: '提交审批（草稿→待审批）' })
  @OperLog('履约交付', '提交订单审批')
  async submitOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.orderService.submit(id, user));
  }

  @Post('order/:id/approve')
  @RequirePerm('srm:order:approve')
  @ApiOperation({ summary: '审批通过（待审批→待发货）' })
  @OperLog('履约交付', '审批通过采购订单')
  async approveOrder(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.orderService.approve(id, body?.remark, user));
  }

  @Post('order/:id/reject')
  @RequirePerm('srm:order:approve')
  @ApiOperation({ summary: '驳回（待审批→草稿）' })
  @OperLog('履约交付', '驳回采购订单')
  async rejectOrder(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.orderService.reject(id, body?.remark, user));
  }

  @Post('order/:id/close')
  @RequirePerm('srm:order:close')
  @ApiOperation({ summary: '关闭订单' })
  @OperLog('履约交付', '关闭采购订单')
  async closeOrder(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    return ApiResult.ok(await this.orderService.close(id, body?.reason));
  }

  @Post('order/:id/cancel')
  @RequirePerm('srm:order:close')
  @ApiOperation({ summary: '取消订单' })
  @OperLog('履约交付', '取消采购订单')
  async cancelOrder(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    return ApiResult.ok(await this.orderService.cancel(id, body?.reason));
  }

  @Post('order/batch/submit')
  @RequirePerm('srm:order:submit')
  @ApiOperation({ summary: '批量提交订单审批' })
  @OperLog('履约交付', '批量提交订单审批')
  async batchSubmitOrder(@Body() body: any, @CurrentUser() user: LoginUser) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.orderService.batchSubmit(ids, user));
  }

  @Post('order/batch/approve')
  @RequirePerm('srm:order:approve')
  @ApiOperation({ summary: '批量审批通过订单' })
  @OperLog('履约交付', '批量审批采购订单')
  async batchApproveOrder(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.orderService.batchApprove(ids, body?.remark, user));
  }

  @Post('order/batch/reject')
  @RequirePerm('srm:order:approve')
  @ApiOperation({ summary: '批量驳回订单' })
  @OperLog('履约交付', '批量驳回采购订单')
  async batchRejectOrder(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.orderService.batchReject(ids, body?.remark, user));
  }

  // ---------------- 收货 ----------------

  @Get('receipt/page')
  @RequirePerm('srm:receipt:list')
  @ApiOperation({ summary: '收货分页列表' })
  async receiptPage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.receiptService.page(query, user));
  }

  @Get('receipt/receivable')
  @RequirePerm('srm:receipt:list')
  @ApiOperation({ summary: '可收货订单（待发货/部分到货）' })
  async receivable(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(
      await this.orderService.receivableList(user.isAdmin ? undefined : user.userId),
    );
  }

  @Get('receipt/export')
  @RequirePerm('srm:receipt:list')
  @ApiOperation({ summary: '导出收货台账 Excel' })
  async exportReceipt(@Query() query: any, @CurrentUser() user: LoginUser, @Res() res: Response) {
    const buffer = await this.receiptService.exportExcel(
      { ...query, ids: normalizeIds(query?.ids) },
      user,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="receipts_${Date.now()}.xlsx"`,
    );
    res.end(Buffer.from(buffer));
  }

  @Get('receipt/:id')
  @RequirePerm('srm:receipt:list')
  @ApiOperation({ summary: '收货单详情' })
  async receiptDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.receiptService.detail(id, user));
  }

  @Post('receipt')
  @RequirePerm('srm:receipt:add')
  @ApiOperation({ summary: '登记收货' })
  @OperLog('履约交付', '登记收货')
  async createReceipt(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.receiptService.create(body, user));
  }

  @Delete('receipt/:id')
  @RequirePerm('srm:receipt:remove')
  @ApiOperation({ summary: '删除收货单' })
  @OperLog('履约交付', '删除收货单')
  async removeReceipt(@Param('id', ParseIntPipe) id: number) {
    await this.receiptService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }
}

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
import { FinanceService } from './finance.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';
import { assertBatchIds, normalizeIds, runBatch } from '../../common/batch';

/**
 * 付款 / 发票 / 对账 / 三单匹配（B1 / C8）。
 */
@ApiTags('财务结算')
@Controller('finance')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  // ---------------- 发票 ----------------

  @Get('invoice/page')
  @RequirePerm('srm:invoice:list')
  @ApiOperation({ summary: '发票分页列表' })
  async invoicePage(@Query() query: any) {
    return ApiResult.ok(await this.financeService.invoicePage(query));
  }

  @Get('invoice/:id')
  @RequirePerm('srm:invoice:list')
  @ApiOperation({ summary: '发票详情' })
  async invoiceDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.financeService.invoiceDetail(id));
  }

  @Post('invoice')
  @RequirePerm('srm:invoice:add')
  @ApiOperation({ summary: '录入发票' })
  @OperLog('财务结算', '录入发票')
  async createInvoice(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.financeService.createInvoice(body, user));
  }

  @Post('invoice/:id/verify')
  @RequirePerm('srm:invoice:approve')
  @ApiOperation({ summary: '发票查验（通过/驳回）' })
  @OperLog('财务结算', '发票查验')
  async verifyInvoice(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.financeService.verifyInvoice(id, user, body?.approved !== false, body?.remark),
    );
  }

  // ---------------- 付款 ----------------

  @Get('payment/page')
  @RequirePerm('srm:payment:list')
  @ApiOperation({ summary: '付款单分页列表' })
  async paymentPage(@Query() query: any) {
    return ApiResult.ok(await this.financeService.paymentPage(query));
  }

  @Get('payment/:id')
  @RequirePerm('srm:payment:list')
  @ApiOperation({ summary: '付款单详情' })
  async paymentDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.financeService.paymentDetail(id));
  }

  @Post('payment')
  @RequirePerm('srm:payment:add')
  @ApiOperation({ summary: '申请付款' })
  @OperLog('财务结算', '申请付款')
  async createPayment(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.financeService.createPayment(body, user));
  }

  @Post('payment/:id/approve')
  @RequirePerm('srm:payment:approve')
  @ApiOperation({ summary: '付款审批' })
  @OperLog('财务结算', '付款审批')
  async approvePayment(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.financeService.approvePayment(id, user, body?.approved !== false, body?.remark),
    );
  }

  @Post('payment/:id/pay')
  @RequirePerm('srm:payment:pay')
  @ApiOperation({ summary: '确认付款' })
  @OperLog('财务结算', '确认付款')
  async pay(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.financeService.pay(id, body));
  }

  // ---------------- 三单匹配 ----------------

  @Get('match/page')
  @RequirePerm('srm:match:list')
  @ApiOperation({ summary: '三单匹配列表' })
  async matchPage(@Query() query: any) {
    return ApiResult.ok(await this.financeService.matchPage(query));
  }

  @Post('match/order/:orderId')
  @RequirePerm('srm:match:run')
  @ApiOperation({ summary: '对指定订单执行三单匹配' })
  @OperLog('财务结算', '执行三单匹配')
  async matchOrder(@Param('orderId', ParseIntPipe) orderId: number) {
    return ApiResult.ok(await this.financeService.matchOrder(orderId));
  }

  // ---------------- 对账 ----------------

  @Get('recon/page')
  @RequirePerm('srm:recon:list')
  @ApiOperation({ summary: '对账单分页列表' })
  async reconPage(@Query() query: any) {
    return ApiResult.ok(await this.financeService.reconPage(query));
  }

  @Get('recon/:id')
  @RequirePerm('srm:recon:list')
  @ApiOperation({ summary: '对账单详情' })
  async reconDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.financeService.reconDetail(id));
  }

  @Post('recon')
  @RequirePerm('srm:recon:add')
  @ApiOperation({ summary: '生成对账单' })
  @OperLog('财务结算', '生成对账单')
  async generateReconciliation(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.financeService.generateReconciliation(body, user));
  }

  @Post('recon/:id/send')
  @RequirePerm('srm:recon:send')
  @ApiOperation({ summary: '发送对账单给供应商' })
  @OperLog('财务结算', '发送对账单')
  async sendReconciliation(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.financeService.sendReconciliation(id));
  }

  @Post('recon/:id/settle')
  @RequirePerm('srm:recon:settle')
  @ApiOperation({ summary: '对账单结清' })
  @OperLog('财务结算', '对账单结清')
  async settleReconciliation(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.financeService.settleReconciliation(id));
  }

  // ---------------- 批量 ----------------

  @Post('payment/batch/approve')
  @RequirePerm('srm:payment:approve')
  @ApiOperation({ summary: '批量审批付款单' })
  @OperLog('财务结算', '批量审批付款')
  async batchApprovePayment(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(
      await runBatch(ids, (id) => this.financeService.approvePayment(id, user, true, body?.remark)),
    );
  }

  @Post('invoice/batch/verify')
  @RequirePerm('srm:invoice:approve')
  @ApiOperation({ summary: '批量查验发票' })
  @OperLog('财务结算', '批量查验发票')
  async batchVerifyInvoice(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(
      await runBatch(ids, (id) =>
        this.financeService.verifyInvoice(id, user, true, body?.remark),
      ),
    );
  }
}

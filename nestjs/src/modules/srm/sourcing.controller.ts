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
import { PurchaseRequestService } from './purchase-request.service';
import { InquiryService } from './inquiry.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';
import { Response } from 'express';
import { Res } from '@nestjs/common';
import { assertBatchIds, normalizeIds } from '../../common/batch';

@ApiTags('采购寻源')
@Controller('sourcing')
export class SourcingController {
  constructor(
    private readonly requestService: PurchaseRequestService,
    private readonly inquiryService: InquiryService,
  ) {}

  // ---------------- 采购申请 ----------------

  @Get('request/page')
  @RequirePerm('srm:request:list')
  @ApiOperation({ summary: '采购申请分页列表' })
  async requestPage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.requestService.page(query, user));
  }

  @Get('request/:id')
  @RequirePerm('srm:request:list')
  @ApiOperation({ summary: '采购申请详情' })
  async requestDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.requestService.detail(id, user));
  }

  @Post('request')
  @RequirePerm('srm:request:add')
  @ApiOperation({ summary: '新增采购申请' })
  @OperLog('采购寻源', '新增采购申请')
  async createRequest(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.requestService.create(body, user));
  }

  @Put('request/:id')
  @RequirePerm('srm:request:edit')
  @ApiOperation({ summary: '修改采购申请' })
  @OperLog('采购寻源', '修改采购申请')
  async updateRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.requestService.update(id, body, user));
  }

  @Delete('request/:id')
  @RequirePerm('srm:request:remove')
  @ApiOperation({ summary: '删除采购申请' })
  @OperLog('采购寻源', '删除采购申请')
  async removeRequest(@Param('id', ParseIntPipe) id: number) {
    await this.requestService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('request/:id/submit')
  @RequirePerm('srm:request:submit')
  @ApiOperation({ summary: '提交审批' })
  @OperLog('采购寻源', '提交采购申请审批')
  async submitRequest(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.requestService.submit(id, user));
  }

  @Post('request/:id/approve')
  @RequirePerm('srm:request:approve')
  @ApiOperation({ summary: '审批通过' })
  @OperLog('采购寻源', '审批通过采购申请')
  async approveRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.requestService.approve(id, body?.remark, user));
  }

  @Post('request/:id/reject')
  @RequirePerm('srm:request:approve')
  @ApiOperation({ summary: '驳回' })
  @OperLog('采购寻源', '驳回采购申请')
  async rejectRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.requestService.reject(id, body?.remark, user));
  }

  @Post('request/:id/convert')
  @RequirePerm('srm:request:convert')
  @ApiOperation({ summary: '整单转询价' })
  @OperLog('采购寻源', '采购申请转询价')
  async convertRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.requestService.convertToInquiry(id, body, user));
  }

  @Post('request/batch/submit')
  @RequirePerm('srm:request:submit')
  @ApiOperation({ summary: '批量提交采购申请审批' })
  @OperLog('采购寻源', '批量提交采购申请')
  async batchSubmitRequest(@Body() body: any, @CurrentUser() user: LoginUser) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.requestService.batchSubmit(ids, user));
  }

  @Post('request/batch/approve')
  @RequirePerm('srm:request:approve')
  @ApiOperation({ summary: '批量审批通过采购申请' })
  @OperLog('采购寻源', '批量审批采购申请')
  async batchApproveRequest(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.requestService.batchApprove(ids, body?.remark, user));
  }

  @Post('request/batch/reject')
  @RequirePerm('srm:request:approve')
  @ApiOperation({ summary: '批量驳回采购申请' })
  @OperLog('采购寻源', '批量驳回采购申请')
  async batchRejectRequest(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.requestService.batchReject(ids, body?.remark, user));
  }

  // ---------------- 询价单 ----------------

  @Get('inquiry/page')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '询价单分页列表' })
  async inquiryPage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.inquiryService.page(query, user));
  }

  @Get('inquiry/export')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '导出询价单 Excel' })
  async exportInquiry(@Query() query: any, @CurrentUser() user: LoginUser, @Res() res: Response) {
    const buffer = await this.inquiryService.exportExcel(
      { ...query, ids: normalizeIds(query?.ids) },
      user,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="inquiries_${Date.now()}.xlsx"`,
    );
    res.end(Buffer.from(buffer));
  }

  @Get('inquiry/:id')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '询价单详情' })
  async inquiryDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.inquiryService.detail(id, user));
  }

  @Post('inquiry')
  @RequirePerm('srm:inquiry:add')
  @ApiOperation({ summary: '新建询价单（比价采购）' })
  @OperLog('采购寻源', '新建询价单')
  async createInquiry(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.inquiryService.create(body, user));
  }

  @Put('inquiry/:id')
  @RequirePerm('srm:inquiry:edit')
  @ApiOperation({ summary: '修改询价单' })
  @OperLog('采购寻源', '修改询价单')
  async updateInquiry(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.inquiryService.update(id, body, user));
  }

  @Delete('inquiry/:id')
  @RequirePerm('srm:inquiry:remove')
  @ApiOperation({ summary: '删除询价单' })
  @OperLog('采购寻源', '删除询价单')
  async removeInquiry(@Param('id', ParseIntPipe) id: number) {
    await this.inquiryService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('inquiry/:id/publish')
  @RequirePerm('srm:inquiry:publish')
  @ApiOperation({ summary: '发布询价（草稿→报价中）' })
  @OperLog('采购寻源', '发布询价')
  async publishInquiry(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.inquiryService.publish(id, user));
  }

  @Post('inquiry/:id/close')
  @RequirePerm('srm:inquiry:close')
  @ApiOperation({ summary: '截止询价（报价中→已截止）' })
  @OperLog('采购寻源', '截止询价')
  async closeInquiry(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    return ApiResult.ok(await this.inquiryService.close(id, body?.reason));
  }

  @Post('inquiry/:id/fail')
  @RequirePerm('srm:inquiry:close')
  @ApiOperation({ summary: '询价流标' })
  @OperLog('采购寻源', '询价流标')
  async failInquiry(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    return ApiResult.ok(await this.inquiryService.fail(id, body?.reason));
  }

  // ---------------- 报价 ----------------

  @Get('inquiry/:id/quotes')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '询价单的报价列表' })
  async quoteList(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.inquiryService.quoteList(id));
  }

  @Get('quote/:id')
  @RequirePerm('srm:inquiry:list')
  @ApiOperation({ summary: '报价详情' })
  async quoteDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.inquiryService.quoteDetail(id));
  }

  @Post('inquiry/batch/publish')
  @RequirePerm('srm:inquiry:publish')
  @ApiOperation({ summary: '批量发布询价' })
  @OperLog('采购寻源', '批量发布询价')
  async batchPublishInquiry(@Body() body: any, @CurrentUser() user: LoginUser) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.inquiryService.batchPublish(ids, user));
  }

  @Post('inquiry/batch/close')
  @RequirePerm('srm:inquiry:close')
  @ApiOperation({ summary: '批量截止询价' })
  @OperLog('采购寻源', '批量截止询价')
  async batchCloseInquiry(@Body() body: { ids?: number[]; reason?: string }) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(await this.inquiryService.batchClose(ids, body?.reason));
  }

  @Post('inquiry/:id/quote')
  @RequirePerm('srm:inquiry:quote')
  @ApiOperation({ summary: '录入供应商报价（采购员代录）' })
  @OperLog('采购寻源', '录入供应商报价')
  async addQuote(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.inquiryService.addQuote(id, body, user));
  }

  // ---------------- 比价与定标 ----------------

  @Get('inquiry/:id/compare')
  @RequirePerm('srm:inquiry:compare')
  @ApiOperation({ summary: '比价矩阵（最低价/最快交期/综合得分/名次）' })
  async compare(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.inquiryService.compare(id));
  }

  @Post('inquiry/:id/award')
  @RequirePerm('srm:inquiry:award')
  @ApiOperation({ summary: '定标（已截止→已定标）' })
  @OperLog('采购寻源', '询价定标')
  async award(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.inquiryService.award(id, body));
  }
}

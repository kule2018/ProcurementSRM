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
import { InventoryService } from './inventory.service';
import { ReturnService } from './return.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';
import { assertBatchIds, normalizeIds, runBatch } from '../../common/batch';

/**
 * 库存（B3）与退货质量（B2）。
 */
@ApiTags('库存与售后')
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly returnService: ReturnService,
  ) {}

  @Get('page')
  @RequirePerm('srm:inventory:list')
  @ApiOperation({ summary: '库存台账分页' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.inventoryService.page(query));
  }

  @Get('txn/page')
  @RequirePerm('srm:inventory:list')
  @ApiOperation({ summary: '库存流水分页' })
  async txnPage(@Query() query: any) {
    return ApiResult.ok(await this.inventoryService.txnPage(query));
  }

  @Get('material/:materialId')
  @RequirePerm('srm:inventory:list')
  @ApiOperation({ summary: '某物料的库存明细' })
  async detail(@Param('materialId', ParseIntPipe) materialId: number) {
    return ApiResult.ok(await this.inventoryService.detail(materialId));
  }

  @Get('shortage')
  @RequirePerm('srm:inventory:list')
  @ApiOperation({ summary: '低于安全库存的预警清单' })
  async shortage(@Query() query: any) {
    return ApiResult.ok(await this.inventoryService.shortageList(Number(query.limit ?? 50)));
  }

  @Post('adjust')
  @RequirePerm('srm:inventory:adjust')
  @ApiOperation({ summary: '盘点调整' })
  @OperLog('库存管理', '盘点调整')
  async adjust(
    @Body() body: { materialId: number; quantity: number; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.inventoryService.adjust(
        body.materialId,
        Number(body.quantity),
        user.userId,
        user.nickname,
        body.remark,
      ),
    );
  }

  // ---------------- 退货 ----------------

  @Get('return/page')
  @RequirePerm('srm:return:list')
  @ApiOperation({ summary: '退货单分页列表' })
  async returnPage(@Query() query: any) {
    return ApiResult.ok(await this.returnService.returnPage(query));
  }

  @Get('return/:id')
  @RequirePerm('srm:return:list')
  @ApiOperation({ summary: '退货单详情' })
  async returnDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.returnService.returnDetail(id));
  }

  @Get('return/order/:orderId/returnable')
  @RequirePerm('srm:return:list')
  @ApiOperation({ summary: '某订单的可退数量' })
  async returnable(@Param('orderId', ParseIntPipe) orderId: number) {
    return ApiResult.ok(await this.returnService.returnableItems(orderId));
  }

  @Post('return')
  @RequirePerm('srm:return:add')
  @ApiOperation({ summary: '发起退货' })
  @OperLog('库存管理', '发起退货')
  async createReturn(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.returnService.create(body, user));
  }

  @Post('return/:id/submit')
  @RequirePerm('srm:return:submit')
  @ApiOperation({ summary: '提交退货审批' })
  @OperLog('库存管理', '提交退货审批')
  async submitReturn(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.returnService.submit(id, user));
  }

  @Post('return/:id/approve')
  @RequirePerm('srm:return:approve')
  @ApiOperation({ summary: '退货审批' })
  @OperLog('库存管理', '审批退货')
  async approveReturn(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { approved?: boolean; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.returnService.approve(id, user, body?.approved !== false, body?.remark),
    );
  }

  @Post('return/:id/complete')
  @RequirePerm('srm:return:approve')
  @ApiOperation({ summary: '退货完成（库存回退）' })
  @OperLog('库存管理', '完成退货')
  async completeReturn(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.returnService.complete(id, user));
  }

  @Post('return/batch/approve')
  @RequirePerm('srm:return:approve')
  @ApiOperation({ summary: '批量审批退货单' })
  @OperLog('库存管理', '批量审批退货')
  async batchApproveReturn(
    @Body() body: { ids?: number[]; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    const ids = normalizeIds(body);
    assertBatchIds(ids);
    return ApiResult.ok(
      await runBatch(ids, (id) =>
        this.returnService.approve(id, user, true, body?.remark),
      ),
    );
  }

  // ---------------- 质量异常 ----------------

  @Get('quality/page')
  @RequirePerm('srm:quality:list')
  @ApiOperation({ summary: '质量异常分页列表' })
  async issuePage(@Query() query: any) {
    return ApiResult.ok(await this.returnService.issuePage(query));
  }

  @Get('quality/:id')
  @RequirePerm('srm:quality:list')
  @ApiOperation({ summary: '质量异常详情' })
  async issueDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.returnService.issueDetail(id));
  }

  @Post('quality')
  @RequirePerm('srm:quality:add')
  @ApiOperation({ summary: '登记质量异常' })
  @OperLog('库存管理', '登记质量异常')
  async createIssue(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.returnService.createIssue(body, user));
  }

  @Put('quality/:id')
  @RequirePerm('srm:quality:handle')
  @ApiOperation({ summary: '处理质量异常' })
  @OperLog('库存管理', '处理质量异常')
  async handleIssue(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.returnService.handleIssue(id, body, user));
  }

  @Get('quality/statistics/overview')
  @RequirePerm('srm:quality:list')
  @ApiOperation({ summary: '质量异常统计（供应商绩效数据源）' })
  async issueStatistics(@Query() query: any) {
    return ApiResult.ok(await this.returnService.issueStatistics(query));
  }
}

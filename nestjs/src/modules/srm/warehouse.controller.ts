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
import { WarehouseService } from './warehouse.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/** 仓库/库位主数据、盘点与安全库存预警 */
@ApiTags('仓库与盘点')
@Controller('warehouse')
export class WarehouseController {
  constructor(private readonly warehouseService: WarehouseService) {}

  // ---------------- 仓库（静态路由先于 /:id，避免被参数路由吞掉） ----------------

  @Get('page')
  @RequirePerm('srm:warehouse:list')
  @ApiOperation({ summary: '仓库分页列表' })
  async warehousePage(@Query() query: any) {
    return ApiResult.ok(await this.warehouseService.pageWarehouses(query));
  }

  @Get('low-stock')
  @RequirePerm('srm:warehouse:alert:list')
  @ApiOperation({ summary: '安全库存预警（quantity <= safety_stock）' })
  async lowStock(@Query() query: any) {
    return ApiResult.ok(await this.warehouseService.lowStock(Number(query.limit ?? 100)));
  }

  @Post()
  @RequirePerm('srm:warehouse:add')
  @ApiOperation({ summary: '新增仓库' })
  @OperLog('仓库管理', '新增仓库')
  async createWarehouse(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.warehouseService.createWarehouse(body, user));
  }

  // ---------------- 盘点单 ----------------

  @Get('stock-count/page')
  @RequirePerm('srm:stockcount:list')
  @ApiOperation({ summary: '盘点单分页列表' })
  async stockCountPage(@Query() query: any) {
    return ApiResult.ok(await this.warehouseService.pageStockCounts(query));
  }

  @Get('stock-count/:id')
  @RequirePerm('srm:stockcount:list')
  @ApiOperation({ summary: '盘点单详情' })
  async stockCountDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.warehouseService.stockCountDetail(id));
  }

  @Post('stock-count')
  @RequirePerm('srm:stockcount:add')
  @ApiOperation({ summary: '新建盘点单' })
  @OperLog('盘点管理', '新建盘点单')
  async createStockCount(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.warehouseService.createStockCount(body, user));
  }

  @Put('stock-count/:id')
  @RequirePerm('srm:stockcount:edit')
  @ApiOperation({ summary: '修改盘点单' })
  @OperLog('盘点管理', '修改盘点单')
  async updateStockCount(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.warehouseService.updateStockCount(id, body));
  }

  @Delete('stock-count/:id')
  @RequirePerm('srm:stockcount:remove')
  @ApiOperation({ summary: '删除盘点单（未完成）' })
  @OperLog('盘点管理', '删除盘点单')
  async removeStockCount(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.warehouseService.removeStockCount(id));
  }

  @Post('stock-count/:id/items')
  @RequirePerm('srm:stockcount:edit')
  @ApiOperation({ summary: '添加盘点明细' })
  @OperLog('盘点管理', '添加盘点明细')
  async addStockCountItems(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { items?: any[] },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.warehouseService.addItems(id, body?.items ?? [], user));
  }

  @Post('stock-count/:id/submit')
  @RequirePerm('srm:stockcount:submit')
  @ApiOperation({ summary: '提交盘点（按差异更新库存）' })
  @OperLog('盘点管理', '提交盘点')
  async submitStockCount(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.warehouseService.submit(id, user));
  }

  // ---------------- 仓库详情 / 库位 ----------------

  @Get(':id')
  @RequirePerm('srm:warehouse:list')
  @ApiOperation({ summary: '仓库详情' })
  async warehouseDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.warehouseService.warehouseDetail(id));
  }

  @Put(':id')
  @RequirePerm('srm:warehouse:edit')
  @ApiOperation({ summary: '修改仓库' })
  @OperLog('仓库管理', '修改仓库')
  async updateWarehouse(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.warehouseService.updateWarehouse(id, body));
  }

  @Delete(':id')
  @RequirePerm('srm:warehouse:remove')
  @ApiOperation({ summary: '删除仓库' })
  @OperLog('仓库管理', '删除仓库')
  async removeWarehouse(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.warehouseService.removeWarehouse(id));
  }

  @Get(':id/locations')
  @RequirePerm('srm:warehouse:list')
  @ApiOperation({ summary: '库位分页列表' })
  async locationPage(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: any,
  ) {
    return ApiResult.ok(await this.warehouseService.pageLocations(id, query));
  }

  @Post(':id/locations')
  @RequirePerm('srm:warehouse:add')
  @ApiOperation({ summary: '新增库位' })
  @OperLog('仓库管理', '新增库位')
  async createLocation(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.warehouseService.createLocation(id, body, user));
  }

  @Put(':id/locations/:locationId')
  @RequirePerm('srm:warehouse:edit')
  @ApiOperation({ summary: '修改库位' })
  @OperLog('仓库管理', '修改库位')
  async updateLocation(
    @Param('id', ParseIntPipe) id: number,
    @Param('locationId', ParseIntPipe) locationId: number,
    @Body() body: any,
  ) {
    return ApiResult.ok(await this.warehouseService.updateLocation(id, locationId, body));
  }

  @Delete(':id/locations/:locationId')
  @RequirePerm('srm:warehouse:remove')
  @ApiOperation({ summary: '删除库位' })
  @OperLog('仓库管理', '删除库位')
  async removeLocation(
    @Param('id', ParseIntPipe) id: number,
    @Param('locationId', ParseIntPipe) locationId: number,
  ) {
    return ApiResult.ok(await this.warehouseService.removeLocation(id, locationId));
  }
}

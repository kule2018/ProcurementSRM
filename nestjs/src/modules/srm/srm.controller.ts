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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupplierService } from './supplier.service';
import { MaterialService } from './material.service';
import { SrmDictService } from './srm-dict.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { normalizeIds } from '../../common/batch';

@ApiTags('主数据')
@Controller('srm')
export class SrmController {
  constructor(
    private readonly supplierService: SupplierService,
    private readonly materialService: MaterialService,
    private readonly dictService: SrmDictService,
  ) {}

  @Get('dict')
  @ApiOperation({ summary: '业务字典' })
  dict() {
    return ApiResult.ok(this.dictService.all());
  }

  // ---------------- 供应商 ----------------

  @Get('supplier/page')
  @RequirePerm('srm:supplier:list')
  @ApiOperation({ summary: '供应商分页列表' })
  async supplierPage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.supplierService.page(query, user));
  }

  @Get('supplier/list')
  @ApiOperation({ summary: '合格供应商列表（邀请用）' })
  async supplierList() {
    return ApiResult.ok(await this.supplierService.listQualified());
  }

  @Get('supplier/:id')
  @RequirePerm('srm:supplier:list')
  @ApiOperation({ summary: '供应商详情（含资质附件）' })
  async supplierDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.supplierService.detail(id, user));
  }

  @Post('supplier')
  @RequirePerm('srm:supplier:add')
  @ApiOperation({ summary: '新增供应商' })
  @OperLog('主数据', '新增供应商')
  async createSupplier(@Body() body: any) {
    return ApiResult.ok(await this.supplierService.create(body));
  }

  @Put('supplier/:id')
  @RequirePerm('srm:supplier:edit')
  @ApiOperation({ summary: '修改供应商' })
  @OperLog('主数据', '修改供应商')
  async updateSupplier(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.supplierService.update(id, body));
  }

  @Delete('supplier/:id')
  @RequirePerm('srm:supplier:remove')
  @ApiOperation({ summary: '删除供应商' })
  @OperLog('主数据', '删除供应商')
  async removeSupplier(@Param('id', ParseIntPipe) id: number) {
    await this.supplierService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Put('supplier/:id/status')
  @RequirePerm('srm:supplier:edit')
  @ApiOperation({ summary: '变更供应商状态' })
  @OperLog('主数据', '变更供应商状态')
  async changeSupplierStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status: string },
  ) {
    return ApiResult.ok(await this.supplierService.changeStatus(id, body.status));
  }

  @Post('supplier/:id/qualification')
  @RequirePerm('srm:supplier:edit')
  @ApiOperation({ summary: '上传供应商资质附件' })
  @OperLog('主数据', '上传供应商资质')
  async addQualification(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.supplierService.addQualification(id, body));
  }

  @Delete('qualification/:id')
  @RequirePerm('srm:supplier:edit')
  @ApiOperation({ summary: '删除资质附件' })
  @OperLog('主数据', '删除供应商资质')
  async removeQualification(@Param('id', ParseIntPipe) id: number) {
    await this.supplierService.removeQualification(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Get('supplier/export')
  @RequirePerm('srm:supplier:list')
  @ApiOperation({ summary: '导出供应商 Excel' })
  async exportSupplier(
    @Query() query: any,
    @CurrentUser() user: LoginUser,
    @Res() res: Response,
  ) {
    const buffer = await this.supplierService.exportExcel(
      { ...query, ids: normalizeIds(query?.ids) },
      user,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="suppliers_${Date.now()}.xlsx"`,
    );
    res.end(Buffer.from(buffer));
  }

  @Post('supplier/import')
  @RequirePerm('srm:supplier:add')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: '导入供应商 Excel（逐行反馈失败原因）' })
  @OperLog('主数据', '导入供应商')
  async importSupplier(@UploadedFile() file: Express.Multer.File) {
    if (!file) return ApiResult.fail('未接收到文件');
    return ApiResult.ok(await this.supplierService.importExcel(file.buffer));
  }

  // ---------------- 物料 ----------------

  @Get('material/page')
  @RequirePerm('srm:material:list')
  @ApiOperation({ summary: '物料分页列表' })
  async materialPage(@Query() query: any) {
    return ApiResult.ok(await this.materialService.page(query));
  }

  @Get('material/list')
  @ApiOperation({ summary: '全部物料（下拉用）' })
  async materialList() {
    return ApiResult.ok(await this.materialService.listAll());
  }

  @Get('material/category/tree')
  @ApiOperation({ summary: '物料分类树' })
  async categoryTree() {
    return ApiResult.ok(await this.materialService.categoryTree());
  }

  @Get('material/:id')
  @RequirePerm('srm:material:list')
  @ApiOperation({ summary: '物料详情' })
  async materialDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.materialService.detail(id));
  }

  @Post('material')
  @RequirePerm('srm:material:add')
  @ApiOperation({ summary: '新增物料' })
  @OperLog('主数据', '新增物料')
  async createMaterial(@Body() body: any) {
    return ApiResult.ok(await this.materialService.create(body));
  }

  @Put('material/:id')
  @RequirePerm('srm:material:edit')
  @ApiOperation({ summary: '修改物料' })
  @OperLog('主数据', '修改物料')
  async updateMaterial(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.materialService.update(id, body));
  }

  @Delete('material/:id')
  @RequirePerm('srm:material:remove')
  @ApiOperation({ summary: '删除物料' })
  @OperLog('主数据', '删除物料')
  async removeMaterial(@Param('id', ParseIntPipe) id: number) {
    await this.materialService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('material/category')
  @RequirePerm('srm:material:add')
  @ApiOperation({ summary: '新增物料分类' })
  @OperLog('主数据', '新增物料分类')
  async createCategory(@Body() body: any) {
    return ApiResult.ok(await this.materialService.createCategory(body));
  }

  @Put('material/category/:id')
  @RequirePerm('srm:material:edit')
  @ApiOperation({ summary: '修改物料分类' })
  @OperLog('主数据', '修改物料分类')
  async updateCategory(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.materialService.updateCategory(id, body));
  }

  @Delete('material/category/:id')
  @RequirePerm('srm:material:remove')
  @ApiOperation({ summary: '删除物料分类' })
  @OperLog('主数据', '删除物料分类')
  async removeCategory(@Param('id', ParseIntPipe) id: number) {
    await this.materialService.removeCategory(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Get('material/export')
  @RequirePerm('srm:material:list')
  @ApiOperation({ summary: '导出物料 Excel' })
  async exportMaterial(@Query() query: any, @Res() res: Response) {
    const buffer = await this.materialService.exportExcel({
      ...query,
      ids: normalizeIds(query?.ids),
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="materials_${Date.now()}.xlsx"`,
    );
    res.end(Buffer.from(buffer));
  }

  @Post('material/import')
  @RequirePerm('srm:material:add')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: '导入物料 Excel（逐行反馈失败原因）' })
  @OperLog('主数据', '导入物料')
  async importMaterial(@UploadedFile() file: Express.Multer.File) {
    if (!file) return ApiResult.fail('未接收到文件');
    return ApiResult.ok(await this.materialService.importExcel(file.buffer));
  }

  // ---------------- 价目表 ----------------

  @Get('price/page')
  @RequirePerm('srm:price:list')
  @ApiOperation({ summary: '价目表分页列表（含生效状态）' })
  async pricePage(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.materialService.pricePage(query, user));
  }

  @Post('price')
  @RequirePerm('srm:price:add')
  @ApiOperation({ summary: '新增价目' })
  @OperLog('主数据', '新增价目')
  async createPrice(@Body() body: any) {
    return ApiResult.ok(await this.materialService.createPrice(body));
  }

  @Put('price/:id')
  @RequirePerm('srm:price:edit')
  @ApiOperation({ summary: '修改价目' })
  @OperLog('主数据', '修改价目')
  async updatePrice(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.materialService.updatePrice(id, body));
  }

  @Delete('price/:id')
  @RequirePerm('srm:price:remove')
  @ApiOperation({ summary: '删除价目' })
  @OperLog('主数据', '删除价目')
  async removePrice(@Param('id', ParseIntPipe) id: number) {
    await this.materialService.removePrice(id);
    return ApiResult.ok(null, '删除成功');
  }
}

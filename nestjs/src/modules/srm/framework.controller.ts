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
import { FrameworkService } from './framework.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';

/** 框架协议与订单呼叫。 */
@ApiTags('框架协议')
@Controller('framework')
export class FrameworkController {
  constructor(private readonly frameworkService: FrameworkService) {}

  // ---------------- 框架协议 CRUD ----------------

  @Get('page')
  @RequirePerm('srm:framework:list')
  @ApiOperation({ summary: '框架协议分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.frameworkService.page(query));
  }

  @Post()
  @RequirePerm('srm:framework:add')
  @ApiOperation({ summary: '新建框架协议' })
  @OperLog('框架协议', '新建框架协议')
  async create(@Body() body: any) {
    return ApiResult.ok(await this.frameworkService.create(body));
  }

  @Put(':id')
  @RequirePerm('srm:framework:edit')
  @ApiOperation({ summary: '修改框架协议' })
  @OperLog('框架协议', '修改框架协议')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.frameworkService.update(id, body));
  }

  @Delete(':id')
  @RequirePerm('srm:framework:remove')
  @ApiOperation({ summary: '删除框架协议' })
  @OperLog('框架协议', '删除框架协议')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.frameworkService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post(':id/effect')
  @RequirePerm('srm:framework:effect')
  @ApiOperation({ summary: '框架协议生效' })
  @OperLog('框架协议', '协议生效')
  async effect(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.frameworkService.effect(id));
  }

  @Post(':id/terminate')
  @RequirePerm('srm:framework:terminate')
  @ApiOperation({ summary: '框架协议终止' })
  @OperLog('框架协议', '协议终止')
  async terminate(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.frameworkService.terminate(id, body?.remark));
  }

  // ---------------- 订单呼叫 ----------------

  @Post(':id/call-off')
  @RequirePerm('srm:framework:calloff')
  @ApiOperation({ summary: '按框架协议呼叫订单（扣减协议余量）' })
  @OperLog('框架协议', '订单呼叫')
  async callOff(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.frameworkService.callOff(id, body));
  }

  @Get('call-off/page')
  @RequirePerm('srm:framework:calloff:list')
  @ApiOperation({ summary: '呼叫记录分页列表' })
  async callOffPage(@Query() query: any) {
    return ApiResult.ok(await this.frameworkService.callOffPage(query));
  }

  @Get('call-off/:id')
  @RequirePerm('srm:framework:calloff:list')
  @ApiOperation({ summary: '呼叫单详情' })
  async callOffDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.frameworkService.callOffDetail(id));
  }

  @Post('call-off/:id/cancel')
  @RequirePerm('srm:framework:calloff:cancel')
  @ApiOperation({ summary: '取消呼叫并回补协议余量' })
  @OperLog('框架协议', '取消呼叫')
  async cancelCallOff(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.frameworkService.cancelCallOff(id));
  }

  // 放在动态路由之后不影响匹配（两段路径），但保持 CRUD 详情接口在最后更清晰。
  @Get(':id')
  @RequirePerm('srm:framework:list')
  @ApiOperation({ summary: '框架协议详情（含明细）' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.frameworkService.detail(id));
  }
}

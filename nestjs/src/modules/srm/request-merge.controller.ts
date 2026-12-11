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
import { RequestMergeService } from './request-merge.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';

/** 需求汇总请购合并。 */
@ApiTags('需求汇总合并')
@Controller('request-merge')
export class RequestMergeController {
  constructor(private readonly requestMergeService: RequestMergeService) {}

  @Get('page')
  @RequirePerm('srm:request-merge:list')
  @ApiOperation({ summary: '需求汇总单分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.requestMergeService.page(query));
  }

  @Post()
  @RequirePerm('srm:request-merge:add')
  @ApiOperation({ summary: '新建需求汇总单' })
  @OperLog('需求汇总合并', '新建汇总单')
  async create(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.requestMergeService.create(body, user));
  }

  @Put(':id')
  @RequirePerm('srm:request-merge:edit')
  @ApiOperation({ summary: '修改需求汇总单' })
  @OperLog('需求汇总合并', '修改汇总单')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.requestMergeService.update(id, body));
  }

  @Delete(':id')
  @RequirePerm('srm:request-merge:remove')
  @ApiOperation({ summary: '删除需求汇总单' })
  @OperLog('需求汇总合并', '删除汇总单')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.requestMergeService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post(':id/merge')
  @RequirePerm('srm:request-merge:merge')
  @ApiOperation({ summary: '合并明细并转询价' })
  @OperLog('需求汇总合并', '合并转询价')
  async merge(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.requestMergeService.mergeIntoInquiry(id, body, user));
  }

  @Post(':id/cancel')
  @RequirePerm('srm:request-merge:cancel')
  @ApiOperation({ summary: '取消需求汇总单' })
  @OperLog('需求汇总合并', '取消汇总单')
  async cancel(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.requestMergeService.cancel(id));
  }

  @Get(':id')
  @RequirePerm('srm:request-merge:list')
  @ApiOperation({ summary: '需求汇总单详情（含合并明细）' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.requestMergeService.detail(id));
  }
}

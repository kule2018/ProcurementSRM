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
import { FlowEngineService } from './flow-engine.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';

/**
 * 可配置审批流（C1 / C2 / C3）。
 */
@ApiTags('审批流')
@Controller('flow')
export class FlowController {
  constructor(private readonly flowService: FlowEngineService) {}

  // ---------------- 流程定义 ----------------

  @Get('definition/list')
  @RequirePerm('srm:flow:list')
  @ApiOperation({ summary: '审批流定义列表' })
  async listDefinitions(@Query() query: any) {
    return ApiResult.ok(await this.flowService.listDefinitions(query));
  }

  @Get('definition/:id')
  @RequirePerm('srm:flow:list')
  @ApiOperation({ summary: '审批流定义详情（含节点）' })
  async definitionDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.flowService.definitionDetail(id));
  }

  @Post('definition')
  @RequirePerm('srm:flow:edit')
  @ApiOperation({ summary: '保存审批流定义（新增/修改）' })
  @OperLog('审批流', '保存审批流定义')
  async saveDefinition(@Body() body: any) {
    return ApiResult.ok(await this.flowService.saveDefinition(body));
  }

  @Delete('definition/:id')
  @RequirePerm('srm:flow:edit')
  @ApiOperation({ summary: '删除审批流定义' })
  @OperLog('审批流', '删除审批流定义')
  async removeDefinition(@Param('id', ParseIntPipe) id: number) {
    await this.flowService.removeDefinition(id);
    return ApiResult.ok(null, '删除成功');
  }

  // ---------------- 审批动作 ----------------

  @Post('instance/:id/approve')
  @RequirePerm('srm:flow:approve')
  @ApiOperation({ summary: '审批通过（自动推进到下一节点）' })
  @OperLog('审批流', '审批通过')
  async approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { opinion?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.flowService.approve(id, user.userId, body?.opinion));
  }

  @Post('instance/:id/reject')
  @RequirePerm('srm:flow:approve')
  @ApiOperation({ summary: '驳回（终止流程，退回发起人）' })
  @OperLog('审批流', '驳回审批')
  async reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { opinion?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.flowService.reject(id, user.userId, body?.opinion));
  }

  @Post('instance/:id/return')
  @RequirePerm('srm:flow:approve')
  @ApiOperation({ summary: '退回上一节点' })
  @OperLog('审批流', '退回上一环节')
  async returnToPrevious(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { opinion?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.flowService.returnToPrevious(id, user.userId, body?.opinion),
    );
  }

  @Post('task/:id/transfer')
  @RequirePerm('srm:flow:approve')
  @ApiOperation({ summary: '转办给其他人' })
  @OperLog('审批流', '转办审批任务')
  async transfer(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { toUserId: number; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.flowService.transfer(id, user.userId, Number(body?.toUserId), body?.remark),
    );
  }

  @Post('task/:id/add-sign')
  @RequirePerm('srm:flow:approve')
  @ApiOperation({ summary: '加签（前加签/后加签）' })
  @OperLog('审批流', '加签审批任务')
  async addSign(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { toUserIds: number[]; addSignType?: 'BEFORE' | 'AFTER'; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.flowService.addSign(
        id,
        user.userId,
        body?.toUserIds ?? [],
        body?.addSignType ?? 'BEFORE',
        body?.remark,
      ),
    );
  }

  // ---------------- 查询 ----------------

  @Get('instance/:id')
  @RequirePerm('srm:flow:list')
  @ApiOperation({ summary: '审批实例详情（含全部任务记录）' })
  async instanceDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.flowService.instanceDetail(id));
  }

  @Get('instance/by-biz')
  @RequirePerm('srm:flow:list')
  @ApiOperation({ summary: '按业务单据查审批全景' })
  async byBiz(@Query('bizType') bizType: string, @Query('bizId', ParseIntPipe) bizId: number) {
    return ApiResult.ok(await this.flowService.byBiz(bizType, bizId));
  }

  @Get('my/submitted')
  @ApiOperation({ summary: '我发起的审批' })
  async mySubmitted(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.flowService.mySubmitted(user.userId, query));
  }

  @Get('my/pending')
  @ApiOperation({ summary: '待我审批' })
  async myPending(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.flowService.myPending(user.userId, query));
  }

  @Get('my/handled')
  @ApiOperation({ summary: '我处理过的审批' })
  async myHandled(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.flowService.myHandled(user.userId, query));
  }
}

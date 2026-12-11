import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkbenchService } from './workbench.service';
import { TimelineService } from './timeline.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/**
 * 统一工作台（D2）与单据时间线（D3）。
 */
@ApiTags('工作台')
@Controller('workbench')
export class WorkbenchController {
  constructor(
    private readonly workbenchService: WorkbenchService,
    private readonly timelineService: TimelineService,
  ) {}

  @Get()
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '我的工作台（统一待办/已办视图）' })
  async workbench(
    @CurrentUser() user: LoginUser,
    @Query('scope') scope?: 'todo' | 'done' | 'all',
  ) {
    return ApiResult.ok(await this.workbenchService.workbench(user, scope ?? 'todo'));
  }

  @Get('timeline/:bizType/:bizId')
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '某单据的完整时间线（留痕）' })
  async timeline(
    @Param('bizType') bizType: string,
    @Param('bizId', ParseIntPipe) bizId: number,
  ) {
    return ApiResult.ok(await this.timelineService.list(bizType, bizId));
  }

  @Get('my-actions')
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '我最近的操作留痕' })
  async myActions(@CurrentUser() user: LoginUser, @Query('limit') limit = 50) {
    return ApiResult.ok(await this.timelineService.myActions(user.userId, Number(limit)));
  }
}

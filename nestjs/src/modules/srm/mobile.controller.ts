import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MobileService } from './mobile.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/** 移动端 H5 接口：一个首页请求拿到全部关键数据，减少弱网下的往返。 */
@ApiTags('移动端')
@Controller('mobile')
export class MobileController {
  constructor(private readonly mobileService: MobileService) {}

  @Get('home')
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '移动端首页汇总（待办数/我的申请/未读通知）' })
  async home(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.mobileService.home(user));
  }

  @Get('approvals')
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '移动端待审批列表' })
  async approvals(@CurrentUser() user: LoginUser, @Query('limit') limit = 50) {
    return ApiResult.ok(await this.mobileService.approveList(user, Number(limit)));
  }

  @Get('receipts')
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '移动端待收货列表' })
  async receipts(@CurrentUser() user: LoginUser, @Query('limit') limit = 50) {
    return ApiResult.ok(await this.mobileService.receiptList(user, Number(limit)));
  }

  @Get('notifications')
  @RequirePerm('workbench:view')
  @ApiOperation({ summary: '移动端通知列表' })
  async notifications(@CurrentUser() user: LoginUser, @Query('limit') limit = 20) {
    return ApiResult.ok(await this.mobileService.notifications(user, Number(limit)));
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupplierPortalService } from './supplier-portal.service';
import { ApiResult, Public, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { SupplierAuthGuard } from '../auth/supplier-auth.guard';
import { OperLog } from '../../common/oper-log.decorator';

/**
 * 供应商外部协同门户（B5）。
 *
 * 与内部后台完全隔离的路由前缀，走独立的守卫与身份体系。
 */
@ApiTags('供应商门户')
@Controller('supplier-portal')
@UseGuards(SupplierAuthGuard)
export class SupplierPortalController {
  constructor(private readonly portalService: SupplierPortalService) {}

  // ---------------- 登录（公开） ----------------

  @Public()
  @Post('login')
  @ApiOperation({ summary: '供应商登录' })
  async login(@Body() body: { username: string; password: string }) {
    return ApiResult.ok(
      await this.portalService.login(body?.username, body?.password),
    );
  }

  // ---------------- 账号 ----------------

  @Get('profile')
  @ApiOperation({ summary: '我的账号信息' })
  async profile(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.portalService.profile(user.userId));
  }

  @Put('profile')
  @ApiOperation({ summary: '修改联系信息' })
  async updateProfile(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.portalService.updateProfile(user.userId, body));
  }

  @Put('password')
  @ApiOperation({ summary: '修改密码' })
  async changePassword(
    @Body() body: { oldPassword: string; newPassword: string },
    @CurrentUser() user: LoginUser,
  ) {
    await this.portalService.changePassword(
      user.userId,
      body?.oldPassword,
      body?.newPassword,
    );
    return ApiResult.ok(null, '密码修改成功');
  }

  // ---------------- 我的询价 ----------------

  @Get('inquiries')
  @ApiOperation({ summary: '邀请我参与的询价单' })
  async myInquiries(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.portalService.myInquiries(user.supplierId, query));
  }

  @Get('inquiries/:id')
  @ApiOperation({ summary: '询价单明细与我的报价' })
  async inquiryDetail(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.portalService.inquiryDetail(id, user.supplierId));
  }

  // ---------------- 自助报价 ----------------

  @Post('inquiries/:id/quote')
  @ApiOperation({ summary: '提交报价' })
  @OperLog('供应商门户', '提交报价')
  async submitQuote(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.portalService.submitQuote(id, user.supplierId, body, user.userId),
    );
  }

  @Post('inquiries/:id/quote/withdraw')
  @ApiOperation({ summary: '撤回报价' })
  @OperLog('供应商门户', '撤回报价')
  async withdrawQuote(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.portalService.withdrawQuote(id, user.supplierId));
  }

  // ---------------- 我的订单与合同 ----------------

  @Get('orders')
  @ApiOperation({ summary: '我的订单' })
  async myOrders(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.portalService.myOrders(user.supplierId, query));
  }

  @Get('orders/:id')
  @ApiOperation({ summary: '订单详情' })
  async orderDetail(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.portalService.orderDetail(id, user.supplierId));
  }

  @Get('contracts')
  @ApiOperation({ summary: '我的合同' })
  async myContracts(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.portalService.myContracts(user.supplierId, query));
  }

  // ---------------- 对账 ----------------

  @Get('reconciliations')
  @ApiOperation({ summary: '我的对账单' })
  async myReconciliations(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.portalService.myReconciliations(user.supplierId, query));
  }

  @Post('reconciliations/:id/confirm')
  @ApiOperation({ summary: '确认对账单 / 提出异议' })
  @OperLog('供应商门户', '确认对账单')
  async confirmReconciliation(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { agreed?: boolean; reply?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.portalService.confirmReconciliation(
        id,
        user.supplierId,
        body?.agreed !== false,
        body?.reply,
      ),
    );
  }
}

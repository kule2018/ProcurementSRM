import { Body, Controller, Get, Headers, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { PasswordPolicyService } from './password-policy.service';
import { Public, ApiResult } from '../../common/response';
import { CurrentUser, LoginUser } from './current-user.decorator';
import { UserCenterService } from '../system/user-center.service';
import { SkipRateLimit } from '../../common/rate-limit.decorator';

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userCenterService: UserCenterService,
    private readonly passwordPolicy: PasswordPolicyService,
  ) {}

  @Public()
  @Post('login')
  @SkipRateLimit()
  @ApiOperation({ summary: '登录' })
  async login(
    @Body() body: { username: string; password: string },
    @Req() req: Request,
  ) {
    const data = await this.authService.login(body.username, body.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return ApiResult.ok(data, '登录成功');
  }

  @Post('logout')
  @ApiOperation({ summary: '退出登录（token 加入黑名单）' })
  async logout(@Headers('authorization') auth: string, @CurrentUser() user: LoginUser) {
    const token = auth?.replace(/^Bearer\s+/i, '');
    await this.authService.logout(token, user.userId);
    return ApiResult.ok(null, '已退出登录');
  }

  @Post('logout-all')
  @ApiOperation({ summary: '退出所有设备（当前用户全部 token 失效）' })
  async logoutAll(@CurrentUser() user: LoginUser) {
    await this.authService.logoutAll(user.userId);
    return ApiResult.ok(null, '已在所有设备上退出登录');
  }

  @Post('refresh')
  @ApiOperation({ summary: '刷新 token' })
  async refresh(
    @Headers('authorization') auth: string,
    @CurrentUser() user: LoginUser,
  ) {
    const token = auth?.replace(/^Bearer\s+/i, '');
    const data = await this.authService.refresh(token, user.userId);
    return ApiResult.ok(data, '登录状态已刷新');
  }

  @Get('profile')
  @ApiOperation({ summary: '获取当前登录用户信息与权限' })
  profile(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(user);
  }

  // ---------------- 个人中心 ----------------

  @Get('center')
  @ApiOperation({ summary: '个人中心：资料 + 我的待办数 + 最近操作' })
  async center(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.userCenterService.getCenter(user));
  }

  @Put('center/profile')
  @ApiOperation({ summary: '修改个人资料（昵称/手机号/邮箱/头像）' })
  async updateProfile(@CurrentUser() user: LoginUser, @Body() body: any) {
    return ApiResult.ok(await this.userCenterService.updateProfile(user, body));
  }

  @Put('center/password')
  @ApiOperation({ summary: '修改本人密码' })
  async changePassword(
    @CurrentUser() user: LoginUser,
    @Body() body: { oldPassword: string; newPassword: string },
  ) {
    await this.authService.changePassword(user.userId, body.oldPassword, body.newPassword);
    return ApiResult.ok(null, '密码修改成功，请重新登录');
  }

  @Get('center/login-logs')
  @ApiOperation({ summary: '我的登录记录' })
  async loginLogs(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.userCenterService.myLoginLogs(user));
  }

  // ---------------- 密码策略与找回（A6） ----------------

  @Public()
  @Get('password-policy')
  @SkipRateLimit()
  @ApiOperation({ summary: '密码策略（前端做实时强度提示）' })
  policy() {
    return ApiResult.ok(this.passwordPolicy.policy());
  }

  @Public()
  @Post('password/forgot')
  @SkipRateLimit()
  @ApiOperation({ summary: '申请重置密码（发送邮件/站内信）' })
  async forgotPassword(@Body() body: { email: string }, @Req() req: Request) {
    const result = await this.passwordPolicy.requestReset(body.email, req.ip);
    // 无论邮箱是否存在都返回成功，避免账号枚举
    return ApiResult.ok(result, '如果该邮箱已注册，重置链接已发送');
  }

  @Public()
  @Get('password/reset-verify')
  @SkipRateLimit()
  @ApiOperation({ summary: '校验重置 token 是否有效' })
  async verifyResetToken(@Query('token') token: string) {
    return ApiResult.ok(await this.passwordPolicy.verifyToken(token));
  }

  @Public()
  @Post('password/reset')
  @SkipRateLimit()
  @ApiOperation({ summary: '用 token 重置密码' })
  async resetPassword(@Body() body: { token: string; newPassword: string }) {
    await this.passwordPolicy.resetByToken(body.token, body.newPassword);
    return ApiResult.ok(null, '密码重置成功，请重新登录');
  }
}

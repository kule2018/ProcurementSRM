import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupplierOnboardingService } from './supplier-onboarding.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/**
 * 供应商自助注册与准入审核。
 */
@ApiTags('供应商准入')
@Controller('supplier-onboarding')
export class SupplierOnboardingController {
  constructor(private readonly onboardingService: SupplierOnboardingService) {}

  @Post('apply')
  @RequirePerm('srm:supplier:onboarding:apply')
  @ApiOperation({ summary: '提交供应商准入申请' })
  @OperLog('供应商准入', '提交注册申请')
  async apply(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.onboardingService.apply(body, user));
  }

  @Get('page')
  @RequirePerm('srm:supplier:onboarding:list')
  @ApiOperation({ summary: '准入申请分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.onboardingService.page(query));
  }

  @Get(':id')
  @RequirePerm('srm:supplier:onboarding:list')
  @ApiOperation({ summary: '准入申请详情' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.onboardingService.detail(id));
  }

  @Post(':id/approve')
  @RequirePerm('srm:supplier:onboarding:approve')
  @ApiOperation({ summary: '通过准入申请（自动建供应商与门户账号）' })
  @OperLog('供应商准入', '通过准入申请')
  async approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.onboardingService.approve(id, user, body?.remark),
    );
  }

  @Post(':id/reject')
  @RequirePerm('srm:supplier:onboarding:approve')
  @ApiOperation({ summary: '驳回准入申请' })
  @OperLog('供应商准入', '驳回准入申请')
  async reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.onboardingService.reject(id, user, body?.remark));
  }
}

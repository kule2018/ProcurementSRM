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
import { InspectionService } from './inspection.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/**
 * 来料检验（IQC）。
 */
@ApiTags('来料检验')
@Controller('inspection')
export class InspectionController {
  constructor(private readonly inspectionService: InspectionService) {}

  @Get('page')
  @RequirePerm('srm:inspection:list')
  @ApiOperation({ summary: '检验单分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.inspectionService.page(query));
  }

  @Post('from-receipt')
  @RequirePerm('srm:inspection:add')
  @ApiOperation({ summary: '由收货单生成检验单' })
  @OperLog('来料检验', '由收货单生成检验单')
  async createFromReceipt(
    @Body() body: { receiptId: number },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.inspectionService.createFromReceipt(Number(body?.receiptId), user),
    );
  }

  @Get(':id')
  @RequirePerm('srm:inspection:list')
  @ApiOperation({ summary: '检验单详情' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.inspectionService.detail(id));
  }

  @Post(':id/submit')
  @RequirePerm('srm:inspection:submit')
  @ApiOperation({ summary: '提交检验结果' })
  @OperLog('来料检验', '提交检验结果')
  async submit(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.inspectionService.submit(id, body, user));
  }
}

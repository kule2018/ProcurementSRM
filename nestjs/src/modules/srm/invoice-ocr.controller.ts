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
import { InvoiceOcrService } from './invoice-ocr.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../../common/current-user.decorator';

/**
 * 发票 OCR 识别、自动三单匹配与人工差异处理。
 */
@ApiTags('发票OCR')
@Controller('invoice-ocr')
export class InvoiceOcrController {
  constructor(private readonly ocrService: InvoiceOcrService) {}

  @Post('submit')
  @RequirePerm('srm:invoice:ocr:submit')
  @ApiOperation({ summary: '提交 OCR 识别结果并自动匹配三单' })
  @OperLog('发票OCR', '提交识别结果')
  async submit(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.ocrService.submitOcr(body, user));
  }

  @Get('page')
  @RequirePerm('srm:invoice:ocr:list')
  @ApiOperation({ summary: 'OCR 识别记录分页列表' })
  async page(@Query() query: any) {
    return ApiResult.ok(await this.ocrService.page(query));
  }

  @Get(':id')
  @RequirePerm('srm:invoice:ocr:list')
  @ApiOperation({ summary: 'OCR 识别记录详情（含匹配差异）' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.ocrService.detail(id));
  }

  @Post(':id/resolve')
  @RequirePerm('srm:invoice:ocr:resolve')
  @ApiOperation({ summary: '人工处理 OCR 匹配差异' })
  @OperLog('发票OCR', '人工处理匹配差异')
  async resolve(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { orderId?: number; supplierId?: number; status?: string; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.ocrService.resolve(id, user, body));
  }
}

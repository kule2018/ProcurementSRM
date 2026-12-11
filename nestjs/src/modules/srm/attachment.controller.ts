import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AttachmentService } from './attachment.service';
import { ApiResult, Public, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';

/**
 * 通用附件（B9 / A7）。
 */
@ApiTags('附件')
@Controller('attachment')
export class AttachmentController {
  constructor(private readonly attachmentService: AttachmentService) {}

  @Post('upload')
  @RequirePerm('srm:attachment:upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: '上传附件（校验类型与大小）' })
  @OperLog('附件管理', '上传附件')
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { bizType: string; bizId: number; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.attachmentService.upload(file, body?.bizType, Number(body?.bizId), user, body?.remark),
    );
  }

  @Get('list')
  @RequirePerm('srm:attachment:list')
  @ApiOperation({ summary: '某业务的附件列表' })
  async list(@Query('bizType') bizType: string, @Query('bizId', ParseIntPipe) bizId: number) {
    return ApiResult.ok(await this.attachmentService.list(bizType, bizId));
  }

  @Get(':id')
  @RequirePerm('srm:attachment:list')
  @ApiOperation({ summary: '附件详情' })
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.attachmentService.detail(id));
  }

  @Delete(':id')
  @RequirePerm('srm:attachment:remove')
  @ApiOperation({ summary: '删除附件' })
  @OperLog('附件管理', '删除附件')
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {
    await this.attachmentService.remove(id, user);
    return ApiResult.ok(null, '删除成功');
  }

  /**
   * 签名下载。
   *
   * 走 @Public 是因为下载链接本身带签名，
   * 签名过期即失效，不需要再带 token。
   */
  @Public()
  @Get(':id/download')
  @ApiOperation({ summary: '按签名下载附件' })
  async download(
    @Param('id', ParseIntPipe) id: number,
    @Query('expires') expires: string,
    @Query('sign') sign: string,
    @Res() res: Response,
  ) {
    const ok = this.attachmentService.verifySignature(
      id,
      Number(expires),
      sign ?? '',
    );
    if (!ok) {
      res.status(403).json({ code: 403, message: '下载链接无效或已过期', data: null });
      return;
    }
    const file = await this.attachmentService.readContent(id);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(file.fileName)}"`,
    );
    res.end(file.buffer);
  }
}

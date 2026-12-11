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
import { SupplierCollabService } from './supplier-collab.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { OperLog } from '../../common/oper-log.decorator';
import { CurrentUser, LoginUser } from '../../common/current-user.decorator';

/**
 * 供应商协同：消息/公告与业务争议。
 */
@ApiTags('供应商协同')
@Controller('supplier-collab')
export class SupplierCollabController {
  constructor(private readonly collabService: SupplierCollabService) {}

  // ---------------- 消息 / 公告 ----------------

  @Get('messages/page')
  @RequirePerm('srm:collab:message:list')
  @ApiOperation({ summary: '供应商消息分页列表' })
  async messagePage(@Query() query: any) {
    return ApiResult.ok(await this.collabService.messagePage(query));
  }

  @Post('messages/announcement')
  @RequirePerm('srm:collab:message:send')
  @ApiOperation({ summary: '公告群发（未指定供应商时群发全部）' })
  @OperLog('供应商协同', '发布公告')
  async broadcast(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(
      await this.collabService.sendMessage(
        { ...body, messageType: 'ANNOUNCEMENT' },
        user,
      ),
    );
  }

  @Post('messages')
  @RequirePerm('srm:collab:message:send')
  @ApiOperation({ summary: '发送消息或公告' })
  @OperLog('供应商协同', '发送消息')
  async sendMessage(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.collabService.sendMessage(body, user));
  }

  @Get('messages/:id')
  @RequirePerm('srm:collab:message:list')
  @ApiOperation({ summary: '消息详情' })
  async messageDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.collabService.messageDetail(id));
  }

  @Put('messages/:id')
  @RequirePerm('srm:collab:message:edit')
  @ApiOperation({ summary: '修改消息' })
  @OperLog('供应商协同', '修改消息')
  async updateMessage(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.collabService.updateMessage(id, body));
  }

  @Delete('messages/:id')
  @RequirePerm('srm:collab:message:remove')
  @ApiOperation({ summary: '删除消息' })
  @OperLog('供应商协同', '删除消息')
  async removeMessage(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.collabService.removeMessage(id));
  }

  @Post('messages/:id/read')
  @RequirePerm('srm:collab:message:list')
  @ApiOperation({ summary: '标记消息已读' })
  @OperLog('供应商协同', '标记消息已读')
  async markMessageRead(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.collabService.markMessageRead(id, user));
  }

  @Post('messages/:id/reply')
  @RequirePerm('srm:collab:message:reply')
  @ApiOperation({ summary: '回复消息' })
  @OperLog('供应商协同', '回复消息')
  async replyMessage(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { replyContent?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.collabService.replyMessage(id, user, body));
  }

  // ---------------- 争议 ----------------

  @Get('disputes/page')
  @RequirePerm('srm:collab:dispute:list')
  @ApiOperation({ summary: '供应商争议分页列表' })
  async disputePage(@Query() query: any) {
    return ApiResult.ok(await this.collabService.disputePage(query));
  }

  @Post('disputes')
  @RequirePerm('srm:collab:dispute:add')
  @ApiOperation({ summary: '发起争议' })
  @OperLog('供应商协同', '发起争议')
  async createDispute(@Body() body: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.collabService.createDispute(body, user));
  }

  @Get('disputes/:id')
  @RequirePerm('srm:collab:dispute:list')
  @ApiOperation({ summary: '争议详情' })
  async disputeDetail(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.collabService.disputeDetail(id));
  }

  @Put('disputes/:id')
  @RequirePerm('srm:collab:dispute:edit')
  @ApiOperation({ summary: '修改争议' })
  @OperLog('供应商协同', '修改争议')
  async updateDispute(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.collabService.updateDispute(id, body));
  }

  @Delete('disputes/:id')
  @RequirePerm('srm:collab:dispute:remove')
  @ApiOperation({ summary: '删除争议' })
  @OperLog('供应商协同', '删除争议')
  async removeDispute(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.collabService.removeDispute(id));
  }

  @Post('disputes/:id/handle')
  @RequirePerm('srm:collab:dispute:handle')
  @ApiOperation({ summary: '受理争议' })
  @OperLog('供应商协同', '受理争议')
  async handleDispute(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.collabService.handleDispute(id, user, body));
  }

  @Post('disputes/:id/resolve')
  @RequirePerm('srm:collab:dispute:resolve')
  @ApiOperation({ summary: '解决争议' })
  @OperLog('供应商协同', '解决争议')
  async resolveDispute(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { solution?: string; remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.collabService.resolveDispute(id, user, body));
  }

  @Post('disputes/:id/close')
  @RequirePerm('srm:collab:dispute:resolve')
  @ApiOperation({ summary: '关闭争议' })
  @OperLog('供应商协同', '关闭争议')
  async closeDispute(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(await this.collabService.closeDispute(id, user, body));
  }
}

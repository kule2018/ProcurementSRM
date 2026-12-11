import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { FeatureFlagService } from './feature-flag.service';
import { NotificationChannelService } from './notification-channel.service';
import { ImportExportService } from './import-export.service';
import { DashboardPreferenceService } from './dashboard-preference.service';
import { CurrencyService } from './currency.service';
import { PushService } from './push.service';
import { AiAlertService } from './ai-alert.service';
import { ScanService } from './scan.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { OperLog } from '../../common/oper-log.decorator';
import { QueueService } from '../../common/queue.service';

/**
 * 平台能力聚合接口：
 * - D5 消息渠道
 * - D7 导入导出
 * - D8 个性化看板
 * - D9 多币种
 * - D10 移动端推送
 * - E2 AI 预警
 * - A9 移动端扫码
 * - F5 灰度开关与版本
 */
@ApiTags('平台能力')
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly featureFlagService: FeatureFlagService,
    private readonly channelService: NotificationChannelService,
    private readonly importExportService: ImportExportService,
    private readonly dashboardPreferenceService: DashboardPreferenceService,
    private readonly currencyService: CurrencyService,
    private readonly pushService: PushService,
    private readonly aiAlertService: AiAlertService,
    private readonly scanService: ScanService,
    private readonly queueService: QueueService,
  ) {}

  // ---------------------------------------------------------------
  // D5 消息渠道
  // ---------------------------------------------------------------

  @Get('channels')
  @RequirePerm('srm:notifychannel:list')
  @ApiOperation({ summary: '消息渠道列表' })
  async channels() {
    return ApiResult.ok(await this.channelService.listChannels());
  }

  @Post('channels')
  @RequirePerm('srm:notifychannel:edit')
  @ApiOperation({ summary: '新增/修改消息渠道' })
  @OperLog('平台能力', '配置消息渠道')
  async saveChannel(@Body() body: any) {
    return ApiResult.ok(await this.channelService.saveChannel(body));
  }

  @Delete('channels/:id')
  @RequirePerm('srm:notifychannel:edit')
  @ApiOperation({ summary: '删除消息渠道' })
  async removeChannel(@Param('id', ParseIntPipe) id: number) {
    await this.channelService.removeChannel(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Get('notify-logs')
  @RequirePerm('srm:notifychannel:list')
  @ApiOperation({ summary: '消息发送日志' })
  async notifyLogs(@Query() query: any) {
    return ApiResult.ok(await this.channelService.logs(query));
  }

  @Post('notify-logs/:id/retry')
  @RequirePerm('srm:notifychannel:edit')
  @ApiOperation({ summary: '重试失败的消息' })
  async retryNotify(@Param('id', ParseIntPipe) id: number) {
    const ok = await this.channelService.retryLog(id);
    return ApiResult.ok(ok, ok ? '重试成功' : '重试失败');
  }

  // ---------------------------------------------------------------
  // D7 导入导出
  // ---------------------------------------------------------------

  @Get('import/templates')
  @RequirePerm('srm:import:list')
  @ApiOperation({ summary: '导入模板列表' })
  async templates(@Query('bizType') bizType?: string) {
    return ApiResult.ok(await this.importExportService.listTemplates(bizType));
  }

  @Post('import/templates')
  @RequirePerm('srm:import:edit')
  @ApiOperation({ summary: '新增/修改导入模板配置' })
  async saveTemplate(@Body() body: any) {
    return ApiResult.ok(await this.importExportService.saveTemplate(body));
  }

  @Delete('import/templates/:id')
  @RequirePerm('srm:import:edit')
  @ApiOperation({ summary: '删除导入模板配置' })
  async removeTemplate(@Param('id', ParseIntPipe) id: number) {
    await this.importExportService.removeTemplate(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Get('import/template-file')
  @RequirePerm('srm:import:list')
  @ApiOperation({ summary: '下载导入模板（Excel）' })
  async downloadTemplate(
    @Query('bizType') bizType: string,
    @Res() res: Response,
  ) {
    const spec = this.templateSpec(bizType);
    if (!spec) {
      res.status(400).json({ code: 400, message: '不支持的导入类型', data: null });
      return;
    }
    const buffer = await this.importExportService.buildTemplate(spec);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(`${bizType}-import-template.xlsx`)}"`,
    );
    res.end(buffer);
  }

  @Post('import/validate')
  @RequirePerm('srm:import:import')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: '上传文件校验（不落库，返回错误清单）' })
  async validate(
    @UploadedFile() file: Express.Multer.File,
    @Query('bizType') bizType: string,
  ) {
    if (!file) {
      throw new BadRequestException('未接收到文件');
    }
    const spec = this.templateSpec(bizType);
    if (!spec) {
      throw new BadRequestException('不支持的导入类型');
    }
    const result = await this.importExportService.validate(spec, file.buffer);
    // 不返回全量数据，只返回统计与错误
    return ApiResult.ok({
      batchNo: result.batchNo,
      total: result.total,
      validCount: result.validCount,
      errorCount: result.errorCount,
      errors: result.errors.slice(0, 200),
    });
  }

  @Get('import/errors')
  @RequirePerm('srm:import:list')
  @ApiOperation({ summary: '某批次的导入错误清单' })
  async importErrors(@Query('batchNo') batchNo: string) {
    return ApiResult.ok(await this.importExportService.listErrors(batchNo));
  }

  @Get('import/error-file')
  @RequirePerm('srm:import:list')
  @ApiOperation({ summary: '下载导入错误行 Excel' })
  async downloadErrorFile(@Query('batchNo') batchNo: string, @Res() res: Response) {
    const buffer = await this.importExportService.buildErrorFile(batchNo);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(`import-errors-${batchNo}.xlsx`)}"`,
    );
    res.end(buffer);
  }

  // ---------------------------------------------------------------
  // D8 个性化看板
  // ---------------------------------------------------------------

  @Get('dashboard/preference')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '我的看板配置' })
  async dashboardPreference(
    @CurrentUser() user: LoginUser,
    @Query('dashboardCode') dashboardCode?: string,
  ) {
    return ApiResult.ok(
      await this.dashboardPreferenceService.get(user.userId, dashboardCode),
    );
  }

  @Put('dashboard/preference')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '保存我的看板配置' })
  async saveDashboardPreference(@CurrentUser() user: LoginUser, @Body() body: any) {
    return ApiResult.ok(await this.dashboardPreferenceService.save(user.userId, body));
  }

  @Post('dashboard/reset')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '恢复默认看板布局' })
  async resetDashboard(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.dashboardPreferenceService.reset(user.userId));
  }

  @Get('dashboard/templates')
  @RequirePerm('dashboard:view')
  @ApiOperation({ summary: '可选看板模板' })
  async dashboardTemplates() {
    return ApiResult.ok(await this.dashboardPreferenceService.dashboards());
  }

  // ---------------------------------------------------------------
  // D9 多币种
  // ---------------------------------------------------------------

  @Get('currencies')
  @ApiOperation({ summary: '币种列表' })
  async currencies() {
    return ApiResult.ok(await this.currencyService.listCurrencies());
  }

  @Post('currencies')
  @RequirePerm('srm:currency:edit')
  @ApiOperation({ summary: '新增/修改币种' })
  async saveCurrency(@Body() body: any) {
    return ApiResult.ok(await this.currencyService.saveCurrency(body));
  }

  @Delete('currencies/:id')
  @RequirePerm('srm:currency:edit')
  @ApiOperation({ summary: '删除币种' })
  async removeCurrency(@Param('id', ParseIntPipe) id: number) {
    await this.currencyService.removeCurrency(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Get('exchange-rates')
  @ApiOperation({ summary: '汇率列表' })
  async rates(@Query() query: any) {
    return ApiResult.ok(await this.currencyService.listRates(query));
  }

  @Post('exchange-rates')
  @RequirePerm('srm:currency:edit')
  @ApiOperation({ summary: '维护汇率' })
  async saveRate(@Body() body: any) {
    const id = await this.currencyService.saveRate(body);
    return ApiResult.ok({ id }, '汇率已保存');
  }

  @Get('currency/convert')
  @ApiOperation({ summary: '金额换算' })
  async convert(
    @Query('amount') amount = '0',
    @Query('from') from = 'CNY',
    @Query('to') to = 'CNY',
    @Query('date') date?: string,
  ) {
    const result = await this.currencyService.convert(Number(amount), from, to, date);
    if (!result) {
      return ApiResult.ok(null, `未找到 ${from} → ${to} 的汇率`);
    }
    return ApiResult.ok(result);
  }

  // ---------------------------------------------------------------
  // D10 移动端推送
  // ---------------------------------------------------------------

  @Post('push/devices')
  @ApiOperation({ summary: '注册推送设备' })
  async registerDevice(@CurrentUser() user: LoginUser, @Body() body: any) {
    return ApiResult.ok(await this.pushService.register(user.userId, body));
  }

  @Delete('push/devices')
  @ApiOperation({ summary: '注销推送设备' })
  async unregisterDevice(@CurrentUser() user: LoginUser, @Body() body: { deviceToken: string }) {
    return ApiResult.ok(await this.pushService.unregister(user.userId, body.deviceToken));
  }

  @Get('push/devices')
  @ApiOperation({ summary: '我的设备列表' })
  async devices(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.pushService.myDevices(user.userId));
  }

  // ---------------------------------------------------------------
  // E2 AI 预警
  // ---------------------------------------------------------------

  @Get('alerts')
  @RequirePerm('srm:alert:list')
  @ApiOperation({ summary: 'AI 预警分页列表' })
  async alerts(@Query() query: any) {
    return ApiResult.ok(await this.aiAlertService.page(query));
  }

  @Get('alerts/my')
  @ApiOperation({ summary: '我的未处理预警' })
  async myAlerts(@CurrentUser() user: LoginUser, @Query('limit') limit = 20) {
    return ApiResult.ok(await this.aiAlertService.myAlerts(user.userId, Number(limit)));
  }

  @Post('alerts/:id/handle')
  @RequirePerm('srm:alert:handle')
  @ApiOperation({ summary: '处理预警' })
  async handleAlert(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string; ignore?: boolean },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.aiAlertService.handle(id, user.userId, body?.remark, body?.ignore),
    );
  }

  @Post('alerts/scan')
  @RequirePerm('srm:alert:scan')
  @ApiOperation({ summary: '手动触发预警扫描' })
  @OperLog('平台能力', '手动触发预警扫描')
  async scanAlerts() {
    return ApiResult.ok(await this.aiAlertService.scanAll());
  }

  @Get('alerts/stats')
  @RequirePerm('srm:alert:list')
  @ApiOperation({ summary: '预警统计' })
  async alertStats() {
    return ApiResult.ok(await this.aiAlertService.stats());
  }

  // ---------------------------------------------------------------
  // A9 移动端扫码收货
  // ---------------------------------------------------------------

  @Post('scan/parse')
  @RequirePerm('srm:receipt:add')
  @ApiOperation({ summary: '解析扫码内容（定位订单与物料）' })
  async parseScan(@Body() body: { code: string; orderId?: number }) {
    return ApiResult.ok(await this.scanService.parse(body.code, body.orderId));
  }

  @Post('scan/submit')
  @RequirePerm('srm:receipt:add')
  @ApiOperation({ summary: '提交扫码收货' })
  @OperLog('库存管理', '扫码收货')
  async submitScan(
    @Body() body: {
      orderId: number;
      items: Array<{ orderItemId: number; quantity: number }>;
      remark?: string;
    },
    @CurrentUser() user: LoginUser,
  ) {
    return ApiResult.ok(
      await this.scanService.submit(body.orderId, body.items, user, body.remark),
    );
  }

  // ---------------------------------------------------------------
  // F5 灰度开关与版本
  // ---------------------------------------------------------------

  @Get('flags')
  @RequirePerm('srm:flag:list')
  @ApiOperation({ summary: '功能开关列表' })
  async flags() {
    return ApiResult.ok(await this.featureFlagService.list());
  }

  @Post('flags')
  @RequirePerm('srm:flag:edit')
  @ApiOperation({ summary: '新增/修改功能开关' })
  @OperLog('平台能力', '配置功能开关')
  async saveFlag(@Body() body: any) {
    return ApiResult.ok(await this.featureFlagService.save(body));
  }

  @Delete('flags/:id')
  @RequirePerm('srm:flag:edit')
  @ApiOperation({ summary: '删除功能开关' })
  async removeFlag(@Param('id', ParseIntPipe) id: number) {
    await this.featureFlagService.remove(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Post('flags/:id/ratio')
  @RequirePerm('srm:flag:edit')
  @ApiOperation({ summary: '调整灰度比例' })
  @OperLog('平台能力', '调整灰度比例')
  async setRatio(@Param('id', ParseIntPipe) id: number, @Body() body: { ratio: number }) {
    return ApiResult.ok(await this.featureFlagService.setRatio(id, body.ratio));
  }

  @Get('versions')
  @RequirePerm('srm:version:list')
  @ApiOperation({ summary: '发布版本列表' })
  async versions() {
    return ApiResult.ok(await this.featureFlagService.listVersions());
  }

  @Post('versions')
  @RequirePerm('srm:version:edit')
  @ApiOperation({ summary: '发布版本' })
  @OperLog('平台能力', '发布版本')
  async publishVersion(@Body() body: any) {
    return ApiResult.ok(await this.featureFlagService.publish(body));
  }

  @Post('versions/:id/rollback')
  @RequirePerm('srm:version:rollback')
  @ApiOperation({ summary: '回滚版本' })
  @OperLog('平台能力', '回滚版本')
  async rollbackVersion(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { remark?: string },
  ) {
    return ApiResult.ok(await this.featureFlagService.rollback(id, body?.remark));
  }

  @Get('version/current')
  @ApiOperation({ summary: '当前生效版本' })
  async currentVersion() {
    return ApiResult.ok(await this.featureFlagService.currentVersion());
  }

  // ---------------------------------------------------------------
  // F8 消息队列
  // ---------------------------------------------------------------

  @Get('queue/stats')
  @RequirePerm('srm:queue:list')
  @ApiOperation({ summary: '消息队列概况' })
  async queueStats() {
    return ApiResult.ok(await this.queueService.stats());
  }

  @Get('queue/dead-letters')
  @RequirePerm('srm:queue:list')
  @ApiOperation({ summary: '消息队列死信列表' })
  async queueDeadLetters(@Query('limit') limit?: string) {
    return ApiResult.ok(
      await this.queueService.deadLetters(limit ? Number(limit) : 50),
    );
  }

  @Post('queue/dead-letters/:id/retry')
  @RequirePerm('srm:queue:edit')
  @ApiOperation({ summary: '重试一条死信' })
  @OperLog('平台能力', '重试队列死信')
  async queueRetryDeadLetter(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.queueService.retryDeadLetter(id));
  }

  @Post('queue/notifications')
  @RequirePerm('srm:queue:edit')
  @ApiOperation({ summary: '异步发送站内通知（入队）' })
  @OperLog('平台能力', '异步发送站内通知')
  async enqueueNotification(
    @Body()
    body: {
      userId: number;
      title: string;
      content?: string;
      type?: string;
      bizType?: string;
      bizId?: number;
      bizNo?: string;
      messageId?: string;
      delaySeconds?: number;
    },
  ) {
    const messageId = await this.queueService.enqueueNotification(body);
    return ApiResult.ok({ messageId });
  }

  // ---------------------------------------------------------------
  // 内部：导入模板规格
  // ---------------------------------------------------------------

  private templateSpec(bizType: string) {
    const specs: Record<string, any> = {
      SUPPLIER: {
        bizType: 'SUPPLIER',
        templateName: '供应商导入模板',
        uniqueKeys: ['code'],
        remark: '供应商编码必须唯一；级别与状态请填写中文或对应英文枚举',
        fields: [
          { header: '供应商编码', field: 'code', required: true, remark: '唯一编码' },
          { header: '供应商名称', field: 'name', required: true },
          { header: '简称', field: 'shortName' },
          { header: '联系人', field: 'contactName' },
          { header: '联系电话', field: 'contactPhone' },
          { header: '邮箱', field: 'email' },
          { header: '等级', field: 'level', type: 'enum', options: ['STRATEGIC', 'CORE', 'GENERAL', 'ALTERNATE'] },
          { header: '地址', field: 'address' },
          { header: '备注', field: 'remark' },
        ],
      },
      MATERIAL: {
        bizType: 'MATERIAL',
        templateName: '物料导入模板',
        uniqueKeys: ['code'],
        remark: '物料编码必须唯一',
        fields: [
          { header: '物料编码', field: 'code', required: true },
          { header: '物料名称', field: 'name', required: true },
          { header: '分类编码', field: 'categoryCode' },
          { header: '规格', field: 'spec' },
          { header: '单位', field: 'unit', required: true },
          { header: '物料类型', field: 'materialType', type: 'enum', options: ['RAW', 'FINISHED', 'PACKAGING', 'CONSUMABLE'] },
          { header: '是否关键件', field: 'isKey', type: 'enum', options: ['是', '否'] },
          { header: '是否需检验', field: 'needInspect', type: 'enum', options: ['是', '否'] },
          { header: '标准单价', field: 'standardPrice', type: 'number' },
        ],
      },
      PRICE_BOOK: {
        bizType: 'PRICE_BOOK',
        templateName: '采购价目表导入模板',
        uniqueKeys: ['materialCode', 'supplierCode'],
        remark: '同一物料 + 同一供应商只能有一条价目',
        fields: [
          { header: '物料编码', field: 'materialCode', required: true },
          { header: '供应商编码', field: 'supplierCode', required: true },
          { header: '单价', field: 'price', required: true, type: 'number' },
          { header: '币种', field: 'currency' },
          { header: '生效日期', field: 'effectiveDate', type: 'date' },
          { header: '失效日期', field: 'expiryDate', type: 'date' },
        ],
      },
    };
    return specs[bizType] ?? null;
  }
}

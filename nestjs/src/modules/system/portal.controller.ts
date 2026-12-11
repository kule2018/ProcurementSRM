import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiResult } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { TodoService } from './todo.service';
import { SysOperLog } from './entities/sys-oper-log.entity';
import { SysLoginLog } from './entities/sys-login-log.entity';

/**
 * 工作台：待办中心、通知中心、操作审计日志查询。
 * 这几个接口对所有登录用户开放（内部再做权限过滤）。
 */
@ApiTags('工作台')
@Controller('portal')
export class PortalController {
  constructor(
    private readonly todoService: TodoService,
    @InjectRepository(SysOperLog) private readonly operLogRepo: Repository<SysOperLog>,
    @InjectRepository(SysLoginLog) private readonly loginLogRepo: Repository<SysLoginLog>,
  ) {}

  // ---------------- 待办中心 ----------------

  @Get('todo')
  @ApiOperation({ summary: '我的待办（待审批/待报价/待收货/我的进度）' })
  async todo(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.todoService.list(user));
  }

  // ---------------- 通知中心 ----------------

  @Get('notification')
  @ApiOperation({ summary: '我的通知列表' })
  async notifications(
    @CurrentUser() user: LoginUser,
    @Query('onlyUnread') onlyUnread?: string,
  ) {
    return ApiResult.ok(
      await this.todoService.notifications(user, onlyUnread === 'true'),
    );
  }

  @Get('notification/unread-count')
  @ApiOperation({ summary: '未读通知数' })
  async unreadCount(@CurrentUser() user: LoginUser) {
    return ApiResult.ok({ count: await this.todoService.unreadCount(user) });
  }

  @Put('notification/:id/read')
  @ApiOperation({ summary: '标记通知已读' })
  async read(@CurrentUser() user: LoginUser, @Param('id', ParseIntPipe) id: number) {
    const ok = await this.todoService.readNotification(user, id);
    return ApiResult.ok({ ok }, ok ? '已标记为已读' : '通知不存在');
  }

  @Put('notification/read-all')
  @ApiOperation({ summary: '全部标记为已读' })
  async readAll(@CurrentUser() user: LoginUser) {
    const count = await this.todoService.readAll(user);
    return ApiResult.ok({ count }, `已标记 ${count} 条通知为已读`);
  }

  // ---------------- 审计日志 ----------------

  @Get('oper-log')
  @ApiOperation({ summary: '操作审计日志（仅管理员）' })
  async operLog(
    @CurrentUser() user: LoginUser,
    @Query('page') page = 1,
    @Query('pageSize') pageSize = 20,
    @Query('keyword') keyword?: string,
    @Query('module') module?: string,
    @Query('result') result?: string,
  ) {
    if (!user.isAdmin) {
      return ApiResult.ok({ list: [], total: 0, page: Number(page), pageSize: Number(pageSize) });
    }
    const p = Number(page);
    const ps = Number(pageSize);
    const qb = this.operLogRepo.createQueryBuilder('l');
    if (keyword) {
      qb.andWhere('(l.username LIKE :kw OR l.action LIKE :kw OR l.url LIKE :kw)', {
        kw: `%${keyword}%`,
      });
    }
    if (module) qb.andWhere('l.module = :module', { module });
    if (result) qb.andWhere('l.result = :result', { result });
    const [list, total] = await qb
      .orderBy('l.id', 'DESC')
      .skip((p - 1) * ps)
      .take(ps)
      .getManyAndCount();
    return ApiResult.ok({ list, total, page: p, pageSize: ps });
  }

  @Get('login-log')
  @ApiOperation({ summary: '登录日志（仅管理员）' })
  async loginLog(
    @CurrentUser() user: LoginUser,
    @Query('page') page = 1,
    @Query('pageSize') pageSize = 20,
    @Query('keyword') keyword?: string,
  ) {
    if (!user.isAdmin) {
      return ApiResult.ok({ list: [], total: 0, page: Number(page), pageSize: Number(pageSize) });
    }
    const p = Number(page);
    const ps = Number(pageSize);
    const qb = this.loginLogRepo.createQueryBuilder('l');
    if (keyword) {
      qb.andWhere('l.username LIKE :kw OR l.ip LIKE :kw', { kw: `%${keyword}%` });
    }
    const [list, total] = await qb
      .orderBy('l.id', 'DESC')
      .skip((p - 1) * ps)
      .take(ps)
      .getManyAndCount();
    return ApiResult.ok({ list, total, page: p, pageSize: ps });
  }
}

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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SystemService } from './system.service';
import { ApiResult, RequirePerm } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';
import { FileService } from './file.service';
import { OperLog } from '../../common/oper-log.decorator';

@ApiTags('系统管理')
@Controller('system')
export class SystemController {
  constructor(
    private readonly systemService: SystemService,
    private readonly fileService: FileService,
  ) {}

  // ---------------- 用户 ----------------

  @Get('user/page')
  @RequirePerm('system:user:list')
  @ApiOperation({ summary: '用户分页列表' })
  async userPage(
    @Query('page') page = 1,
    @Query('pageSize') pageSize = 10,
    @Query('keyword') keyword?: string,
    @Query('status') status?: string,
  ) {
    const data = await this.systemService.findUserPage(
      Number(page),
      Number(pageSize),
      keyword,
      status !== undefined && status !== '' ? Number(status) : undefined,
    );
    return ApiResult.ok(data);
  }

  @Get('user/:id/roles')
  @RequirePerm('system:user:list')
  @ApiOperation({ summary: '获取用户已分配角色' })
  async userRoles(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.systemService.getUserRoleIds(id));
  }

  @Post('user')
  @RequirePerm('system:user:add')
  @ApiOperation({ summary: '新增用户' })
  @OperLog('系统管理', '新增用户')
  async createUser(@Body() body: any) {
    return ApiResult.ok(await this.systemService.createUser(body, body.roleIds ?? []));
  }

  @Put('user/:id')
  @RequirePerm('system:user:edit')
  @ApiOperation({ summary: '修改用户' })
  @OperLog('系统管理', '修改用户')
  async updateUser(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.systemService.updateUser(id, body, body.roleIds));
  }

  @Delete('user/:id')
  @RequirePerm('system:user:remove')
  @ApiOperation({ summary: '删除用户' })
  @OperLog('系统管理', '删除用户')
  async removeUser(@Param('id', ParseIntPipe) id: number) {
    await this.systemService.removeUser(id);
    return ApiResult.ok(null, '删除成功');
  }

  @Put('user/:id/reset-password')
  @RequirePerm('system:user:reset')
  @ApiOperation({ summary: '重置密码' })
  @OperLog('系统管理', '重置用户密码')
  async resetPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { password?: string },
  ) {
    await this.systemService.resetPassword(id, body?.password);
    return ApiResult.ok(null, '密码已重置');
  }

  // ---------------- 角色 ----------------

  @Get('role/page')
  @RequirePerm('system:role:list')
  @ApiOperation({ summary: '角色分页列表' })
  async rolePage(
    @Query('page') page = 1,
    @Query('pageSize') pageSize = 10,
    @Query('keyword') keyword?: string,
  ) {
    return ApiResult.ok(
      await this.systemService.findRolePage(Number(page), Number(pageSize), keyword),
    );
  }

  @Get('role/list')
  @ApiOperation({ summary: '全部启用角色（下拉用）' })
  async roleList() {
    return ApiResult.ok(await this.systemService.listRoles());
  }

  @Get('role/:id/menus')
  @RequirePerm('system:role:list')
  @ApiOperation({ summary: '获取角色已分配菜单' })
  async roleMenus(@Param('id', ParseIntPipe) id: number) {
    return ApiResult.ok(await this.systemService.getRoleMenuIds(id));
  }

  @Post('role')
  @RequirePerm('system:role:add')
  @ApiOperation({ summary: '新增角色' })
  @OperLog('系统管理', '新增角色')
  async createRole(@Body() body: any) {
    return ApiResult.ok(await this.systemService.createRole(body, body.menuIds ?? []));
  }

  @Put('role/:id')
  @RequirePerm('system:role:edit')
  @ApiOperation({ summary: '修改角色' })
  @OperLog('系统管理', '修改角色')
  async updateRole(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.systemService.updateRole(id, body, body.menuIds));
  }

  @Delete('role/:id')
  @RequirePerm('system:role:remove')
  @ApiOperation({ summary: '删除角色' })
  @OperLog('系统管理', '删除角色')
  async removeRole(@Param('id', ParseIntPipe) id: number) {
    await this.systemService.removeRole(id);
    return ApiResult.ok(null, '删除成功');
  }

  // ---------------- 菜单 ----------------

  @Get('menu/tree')
  @RequirePerm('system:menu:list')
  @ApiOperation({ summary: '菜单树（含隐藏）' })
  async menuTree() {
    return ApiResult.ok(await this.systemService.listAllMenus());
  }

  @Get('menu/routers')
  @ApiOperation({ summary: '当前用户动态路由' })
  async routers(@CurrentUser() user: LoginUser) {
    return ApiResult.ok(await this.systemService.getUserRoutes(user));
  }

  @Post('menu')
  @RequirePerm('system:menu:add')
  @ApiOperation({ summary: '新增菜单' })
  @OperLog('系统管理', '新增菜单')
  async createMenu(@Body() body: any) {
    return ApiResult.ok(await this.systemService.createMenu(body));
  }

  @Put('menu/:id')
  @RequirePerm('system:menu:edit')
  @ApiOperation({ summary: '修改菜单' })
  @OperLog('系统管理', '修改菜单')
  async updateMenu(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.systemService.updateMenu(id, body));
  }

  @Delete('menu/:id')
  @RequirePerm('system:menu:remove')
  @ApiOperation({ summary: '删除菜单' })
  @OperLog('系统管理', '删除菜单')
  async removeMenu(@Param('id', ParseIntPipe) id: number) {
    await this.systemService.removeMenu(id);
    return ApiResult.ok(null, '删除成功');
  }

  // ---------------- 部门 ----------------

  @Get('dept/tree')
  @RequirePerm('system:dept:list')
  @ApiOperation({ summary: '部门树' })
  async deptTree() {
    return ApiResult.ok(await this.systemService.listDepts());
  }

  @Post('dept')
  @RequirePerm('system:dept:add')
  @ApiOperation({ summary: '新增部门' })
  @OperLog('系统管理', '新增部门')
  async createDept(@Body() body: any) {
    return ApiResult.ok(await this.systemService.createDept(body));
  }

  @Put('dept/:id')
  @RequirePerm('system:dept:edit')
  @ApiOperation({ summary: '修改部门' })
  @OperLog('系统管理', '修改部门')
  async updateDept(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResult.ok(await this.systemService.updateDept(id, body));
  }

  @Delete('dept/:id')
  @RequirePerm('system:dept:remove')
  @ApiOperation({ summary: '删除部门' })
  @OperLog('系统管理', '删除部门')
  async removeDept(@Param('id', ParseIntPipe) id: number) {
    await this.systemService.removeDept(id);
    return ApiResult.ok(null, '删除成功');
  }

  // ---------------- 文件 ----------------

  @Get('file/list')
  @RequirePerm('system:file:list')
  @ApiOperation({ summary: '已上传文件列表' })
  async fileList() {
    return ApiResult.ok(await this.fileService.list());
  }

  @Post('file/upload')
  @RequirePerm('system:file:list')
  @ApiOperation({ summary: '文件上传' })
  @UseInterceptors(FileInterceptor('file'))
  @OperLog('系统管理', '上传文件')
  async upload(@UploadedFile() file: Express.Multer.File) {
    return ApiResult.ok(await this.fileService.upload(file));
  }
}

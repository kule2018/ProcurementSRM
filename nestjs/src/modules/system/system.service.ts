import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { SysUser } from './entities/sys-user.entity';
import { SysRole } from './entities/sys-role.entity';
import { SysMenu } from './entities/sys-menu.entity';
import { SysDept } from './entities/sys-dept.entity';
import { SysUserRole } from './entities/sys-user-role.entity';
import { SysRoleMenu } from './entities/sys-role-menu.entity';
import { LoginUser } from '../../common/current-user.decorator';
import { BusinessException } from '../../common/business.exception';

@Injectable()
export class SystemService {
  constructor(
    @InjectRepository(SysUser) private readonly userRepo: Repository<SysUser>,
    @InjectRepository(SysRole) private readonly roleRepo: Repository<SysRole>,
    @InjectRepository(SysMenu) private readonly menuRepo: Repository<SysMenu>,
    @InjectRepository(SysDept) private readonly deptRepo: Repository<SysDept>,
    @InjectRepository(SysUserRole) private readonly userRoleRepo: Repository<SysUserRole>,
    @InjectRepository(SysRoleMenu) private readonly roleMenuRepo: Repository<SysRoleMenu>,
  ) {}

  // ---------------- 用户 ----------------

  async findUserPage(page: number, pageSize: number, keyword?: string, status?: number) {
    const qb = this.userRepo.createQueryBuilder('u');
    if (keyword) {
      qb.andWhere('(u.username LIKE :kw OR u.nickname LIKE :kw OR u.phone LIKE :kw)', {
        kw: `%${keyword}%`,
      });
    }
    if (status !== undefined && status !== null) {
      qb.andWhere('u.status = :status', { status });
    }
    const [list, total] = await qb
      .orderBy('u.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list: list.map((u) => this.maskUser(u)), total };
  }

  async createUser(data: Partial<SysUser>, roleIds: number[] = []) {
    const exists = await this.userRepo.findOne({ where: { username: data.username } });
    if (exists) {
      throw new BusinessException('登录账号已存在');
    }
    const user = this.userRepo.create({
      ...data,
      password: await bcrypt.hash(data.password || '123456', 10),
      status: data.status ?? 1,
      isAdmin: data.isAdmin ?? 0,
    });
    const saved = await this.userRepo.save(user);
    if (roleIds.length) {
      await this.userRoleRepo.save(roleIds.map((roleId) => ({ userId: saved.id, roleId })));
    }
    return this.maskUser(saved);
  }

  async updateUser(id: number, data: Partial<SysUser>, roleIds?: number[]) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    if (data.password) {
      data.password = await bcrypt.hash(data.password, 10);
    } else {
      delete data.password;
    }
    await this.userRepo.save({ ...user, ...data });
    if (roleIds) {
      await this.userRoleRepo.delete({ userId: id });
      if (roleIds.length) {
        await this.userRoleRepo.save(roleIds.map((roleId) => ({ userId: id, roleId })));
      }
    }
    return this.maskUser(await this.userRepo.findOne({ where: { id } }));
  }

  async removeUser(id: number) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    if (user.isAdmin === 1) {
      throw new BusinessException('超级管理员不可删除');
    }
    await this.userRepo.softDelete(id);
    await this.userRoleRepo.delete({ userId: id });
  }

  async resetPassword(id: number, password: string) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    await this.userRepo.update(id, { password: await bcrypt.hash(password || '123456', 10) });
    return ApiOk('密码已重置');
  }

  async getUserRoleIds(id: number): Promise<number[]> {
    const rows = await this.userRoleRepo.find({ where: { userId: id } });
    return rows.map((r) => Number(r.roleId));
  }

  private maskUser(user: SysUser) {
    const { password, ...rest } = user as any;
    return rest;
  }

  // ---------------- 角色 ----------------

  async findRolePage(page: number, pageSize: number, keyword?: string) {
    const qb = this.roleRepo.createQueryBuilder('r');
    if (keyword) {
      qb.andWhere('(r.name LIKE :kw OR r.code LIKE :kw)', { kw: `%${keyword}%` });
    }
    const [list, total] = await qb
      .orderBy('r.sort', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }

  async createRole(data: Partial<SysRole>, menuIds: number[] = []) {
    const exists = await this.roleRepo.findOne({ where: { code: data.code } });
    if (exists) throw new BusinessException('角色标识已存在');
    const role = await this.roleRepo.save(this.roleRepo.create({ ...data, status: data.status ?? 1 }));
    if (menuIds.length) {
      await this.roleMenuRepo.save(menuIds.map((menuId) => ({ roleId: role.id, menuId })));
    }
    return role;
  }

  async updateRole(id: number, data: Partial<SysRole>, menuIds?: number[]) {
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    await this.roleRepo.save({ ...role, ...data });
    if (menuIds) {
      await this.roleMenuRepo.delete({ roleId: id });
      if (menuIds.length) {
        await this.roleMenuRepo.save(menuIds.map((menuId) => ({ roleId: id, menuId })));
      }
    }
    return role;
  }

  async removeRole(id: number) {
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    if (role.code === 'admin') throw new BusinessException('超级管理员角色不可删除');
    await this.roleRepo.softDelete(id);
    await this.roleMenuRepo.delete({ roleId: id });
  }

  async getRoleMenuIds(id: number): Promise<number[]> {
    const rows = await this.roleMenuRepo.find({ where: { roleId: id } });
    return rows.map((r) => Number(r.menuId));
  }

  async listRoles() {
    return this.roleRepo.find({ where: { status: 1 }, order: { sort: 'ASC' } });
  }

  // ---------------- 菜单 ----------------

  async listMenus() {
    const all = await this.menuRepo.find({
      where: { status: 1 },
      order: { sort: 'ASC' },
    });
    return this.buildMenuTree(all);
  }

  async listAllMenus() {
    const all = await this.menuRepo.find({ order: { sort: 'ASC' } });
    return this.buildMenuTree(all);
  }

  private buildMenuTree(all: SysMenu[]) {
    const map = new Map<number, any>();
    all.forEach((m) =>
      map.set(Number(m.id), {
        id: Number(m.id),
        parentId: Number(m.parentId),
        name: m.name,
        path: m.path,
        component: m.component,
        icon: m.icon,
        sort: m.sort,
        type: m.type,
        permission: m.permission,
        visible: m.visible,
        children: [],
      }),
    );
    const roots: any[] = [];
    map.forEach((node) => {
      if (!node.parentId || !map.has(node.parentId)) {
        roots.push(node);
      } else {
        map.get(node.parentId).children.push(node);
      }
    });
    return roots;
  }

  async createMenu(data: Partial<SysMenu>) {
    return this.menuRepo.save(this.menuRepo.create({ ...data, status: data.status ?? 1 }));
  }

  async updateMenu(id: number, data: Partial<SysMenu>) {
    const menu = await this.menuRepo.findOne({ where: { id } });
    if (!menu) throw new NotFoundException('菜单不存在');
    return this.menuRepo.save({ ...menu, ...data });
  }

  async removeMenu(id: number) {
    const children = await this.menuRepo.count({ where: { parentId: id } });
    if (children > 0) throw new BusinessException('存在子菜单，无法删除');
    await this.menuRepo.softDelete(id);
  }

  /** 当前用户可见的动态路由 */
  async getUserRoutes(user: LoginUser) {
    if (user.isAdmin) {
      return this.listAllMenus();
    }
    const userRoles = await this.userRoleRepo.find({ where: { userId: user.userId } });
    const roleIds = userRoles.map((r) => Number(r.roleId));
    if (!roleIds.length) return [];
    const roleMenus = await this.roleMenuRepo.find({ where: { roleId: In(roleIds) } });
    const menuIds = [...new Set(roleMenus.map((r) => Number(r.menuId)))];
    if (!menuIds.length) return [];
    const menus = await this.menuRepo.find({
      where: { id: In(menuIds), status: 1, visible: 1 },
      order: { sort: 'ASC' },
    });
    return this.buildMenuTree(menus);
  }

  // ---------------- 部门 ----------------

  async listDepts() {
    const all = await this.deptRepo.find({ order: { sort: 'ASC' } });
    const map = new Map<number, any>();
    all.forEach((d) =>
      map.set(Number(d.id), {
        id: Number(d.id),
        parentId: Number(d.parentId),
        name: d.name,
        code: d.code,
        sort: d.sort,
        status: d.status,
        children: [],
      }),
    );
    const roots: any[] = [];
    map.forEach((node) => {
      if (!node.parentId || !map.has(node.parentId)) roots.push(node);
      else map.get(node.parentId).children.push(node);
    });
    return roots;
  }

  async createDept(data: Partial<SysDept>) {
    return this.deptRepo.save(this.deptRepo.create({ ...data, status: data.status ?? 1 }));
  }

  async updateDept(id: number, data: Partial<SysDept>) {
    const dept = await this.deptRepo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('部门不存在');
    return this.deptRepo.save({ ...dept, ...data });
  }

  async removeDept(id: number) {
    const children = await this.deptRepo.count({ where: { parentId: id } });
    if (children > 0) throw new BusinessException('存在下级部门，无法删除');
    await this.deptRepo.softDelete(id);
  }
}

function ApiOk(message: string) {
  return { message };
}

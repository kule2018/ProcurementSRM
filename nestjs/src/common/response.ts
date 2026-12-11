import { SetMetadata } from '@nestjs/common';

export const RESPONSE_KEY = 'response';

export interface ResponseBody<T> {
  code: number;
  message: string;
  data: T;
}

/** 统一成功响应 */
export class ApiResult<T = any> {
  constructor(
    public code: number = 200,
    public message: string = '操作成功',
    public data: T = null as T,
  ) {}

  static ok<T>(data: T, message = '操作成功'): ApiResult<T> {
    return new ApiResult(200, message, data);
  }

  static fail(message: string, code = 400): ApiResult<null> {
    return new ApiResult(code, message, null);
  }
}

/** 分页响应 */
export class PageResult<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;

  constructor(list: T[], total: number, page: number, pageSize: number) {
    this.list = list;
    this.total = total;
    this.page = page;
    this.pageSize = pageSize;
  }
}

/** 无需登录 */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** 需要的权限标识 */
export const PERMISSION_KEY = 'permission';
export const RequirePerm = (permission: string) => SetMetadata(PERMISSION_KEY, permission);

/** 需要的角色标识 */
export const ROLE_KEY = 'role';
export const RequireRole = (...roles: string[]) => SetMetadata(ROLE_KEY, roles);

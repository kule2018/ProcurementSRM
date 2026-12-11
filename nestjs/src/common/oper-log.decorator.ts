import { SetMetadata } from '@nestjs/common';

export const OPER_LOG_KEY = 'operLog';

export interface OperLogMeta {
  /** 业务模块，如「供应商管理」 */
  module: string;
  /** 动作描述，如「新增供应商」 */
  action: string;
}

/**
 * 标记该接口需要记录操作审计日志。
 * 由 OperLogInterceptor 自动写入 sys_oper_log。
 */
export const OperLog = (module: string, action: string) =>
  SetMetadata(OPER_LOG_KEY, { module, action } satisfies OperLogMeta);

import { BusinessException } from './business.exception';

/** 单条批量结果 */
export interface BatchItemResult {
  id: number;
  ok: boolean;
  message?: string;
}

/** 批量操作整体结果 */
export interface BatchResult {
  total: number;
  success: number;
  failed: number;
  results: BatchItemResult[];
}

/** 单次批量操作允许处理的最大条数，防止一次请求打爆数据库 */
export const BATCH_MAX_SIZE = 200;

/**
 * 归一化前端传入的 id 列表。
 *
 * 支持三种形态：
 *   [1,2,3]                —— 数组
 *   "1,2,3"                —— 逗号分隔字符串
 *   { ids: [1,2,3] }       —— 对象包裹
 *
 * 非法值直接丢弃并去重，保留原始顺序。
 */
export function normalizeIds(raw: any): number[] {
  let source: any = raw;
  if (source && !Array.isArray(source) && typeof source === 'object') {
    source = source.ids;
  }
  if (source === undefined || source === null || source === '') return [];
  if (!Array.isArray(source)) {
    source = String(source)
      .split(',')
      .map((s) => s.trim());
  }
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const item of source) {
    const n = Number(item);
    if (!Number.isInteger(n) || n <= 0) continue;
    if (seen.has(n)) continue;
    seen.add(n);
    ids.push(n);
  }
  return ids;
}

/**
 * 校验批量 id：为空或超限直接抛业务异常。
 */
export function assertBatchIds(ids: number[]): void {
  if (!ids.length) {
    throw new BusinessException('请先选择要操作的单据');
  }
  if (ids.length > BATCH_MAX_SIZE) {
    throw new BusinessException(`单次最多批量操作 ${BATCH_MAX_SIZE} 条，当前选了 ${ids.length} 条`);
  }
}

/**
 * 逐条执行批量操作，收集每条的结果。
 *
 * 采用「部分成功」语义：某一条失败不影响其余条目，
 * 返回值里带上失败原因，方便前端提示用户。
 */
export async function runBatch(
  ids: number[],
  handler: (id: number) => Promise<any>,
): Promise<BatchResult> {
  const results: BatchItemResult[] = [];
  for (const id of ids) {
    try {
      await handler(id);
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, message: extractMessage(err) });
    }
  }
  const success = results.filter((r) => r.ok).length;
  return {
    total: results.length,
    success,
    failed: results.length - success,
    results,
  };
}

/** 从各类异常中提取可展示给用户的中文提示 */
export function extractMessage(err: any): string {
  const response = err?.response;
  if (response) {
    const msg = (response as any).message;
    if (Array.isArray(msg)) return msg.join('；');
    if (typeof msg === 'string' && msg) return msg;
  }
  if (typeof err?.message === 'string' && err.message) return err.message;
  return '操作失败';
}

import {
  assertBatchIds,
  extractMessage,
  normalizeIds,
  runBatch,
} from './batch';
import { BusinessException } from './business.exception';

describe('normalizeIds', () => {
  it('支持数组入参', () => {
    expect(normalizeIds([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('支持逗号分隔字符串', () => {
    expect(normalizeIds('1,2,3')).toEqual([1, 2, 3]);
    expect(normalizeIds('1, 2 ,3')).toEqual([1, 2, 3]);
  });

  it('支持 { ids: [...] } 对象包裹', () => {
    expect(normalizeIds({ ids: [4, 5] })).toEqual([4, 5]);
  });

  it('丢弃非法值并去重', () => {
    expect(normalizeIds([1, 'x', 0, -2, 1.5, 2, null, 3])).toEqual([1, 2, 3]);
  });

  it('空值返回空数组', () => {
    expect(normalizeIds(undefined)).toEqual([]);
    expect(normalizeIds(null)).toEqual([]);
    expect(normalizeIds('')).toEqual([]);
    expect(normalizeIds([])).toEqual([]);
  });
});

describe('assertBatchIds', () => {
  it('为空时抛业务异常', () => {
    expect(() => assertBatchIds([])).toThrow(BusinessException);
  });

  it('超过上限时抛业务异常', () => {
    const ids = Array.from({ length: 201 }, (_, i) => i + 1);
    expect(() => assertBatchIds(ids)).toThrow(BusinessException);
  });

  it('正常范围不抛异常', () => {
    expect(() => assertBatchIds([1, 2])).not.toThrow();
  });
});

describe('runBatch', () => {
  it('全部成功时 failed 为 0', async () => {
    const result = await runBatch([1, 2, 3], async (id) => id * 2);
    expect(result.total).toBe(3);
    expect(result.success).toBe(3);
    expect(result.failed).toBe(0);
    expect(result.results.every((r) => r.ok)).toBe(true);
  });

  it('部分失败不影响其它条目，并记录失败原因', async () => {
    const result = await runBatch([1, 2, 3], async (id) => {
      if (id === 2) throw new BusinessException('状态不对');
      return id;
    });
    expect(result.total).toBe(3);
    expect(result.success).toBe(2);
    expect(result.failed).toBe(1);
    const failed = result.results.find((r) => r.id === 2);
    expect(failed?.ok).toBe(false);
    expect(failed?.message).toBe('状态不对');
  });

  it('全部失败时 success 为 0', async () => {
    const result = await runBatch([1, 2], async () => {
      throw new Error('boom');
    });
    expect(result.success).toBe(0);
    expect(result.failed).toBe(2);
  });
});

describe('extractMessage', () => {
  it('优先取 HttpException 的 response.message', () => {
    const err = new BusinessException('只有待审批状态可以审批');
    expect(extractMessage(err)).toBe('只有待审批状态可以审批');
  });

  it('数组型 message 拼接为字符串', () => {
    const err = { response: { message: ['a', 'b'] } };
    expect(extractMessage(err)).toBe('a；b');
  });

  it('兜底返回操作失败', () => {
    expect(extractMessage({})).toBe('操作失败');
  });
});

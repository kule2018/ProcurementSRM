import { BusinessException } from './business.exception';
import { ERROR_CODE, ERROR_MESSAGE } from './error-code';

describe('BusinessException', () => {
  it('默认使用 OPERATION_FAILED 错误码', () => {
    const e = new BusinessException('出错了');
    const body = e.getResponse() as any;
    expect(body.code).toBe(ERROR_CODE.OPERATION_FAILED);
    expect(body.message).toBe('出错了');
  });

  it('可以指定错误码与 HTTP 状态码', () => {
    const e = new BusinessException('供应商不存在', ERROR_CODE.SUPPLIER_NOT_FOUND, 404);
    const body = e.getResponse() as any;
    expect(body.code).toBe(ERROR_CODE.SUPPLIER_NOT_FOUND);
    expect(e.getStatus()).toBe(404);
  });

  it('错误码段位划分正确', () => {
    expect(ERROR_CODE.SUCCESS).toBe(0);
    // 通用 1xxxx
    expect(ERROR_CODE.PARAM_INVALID).toBeGreaterThanOrEqual(10000);
    expect(ERROR_CODE.PARAM_INVALID).toBeLessThan(20000);
    // 认证 2xxxx
    expect(ERROR_CODE.UNAUTHORIZED).toBeGreaterThanOrEqual(20000);
    expect(ERROR_CODE.UNAUTHORIZED).toBeLessThan(30000);
    // 主数据 3xxxx
    expect(ERROR_CODE.SUPPLIER_NOT_FOUND).toBeGreaterThanOrEqual(30000);
    expect(ERROR_CODE.SUPPLIER_NOT_FOUND).toBeLessThan(40000);
    // 寻源 4xxxx
    expect(ERROR_CODE.REQUEST_NOT_FOUND).toBeGreaterThanOrEqual(40000);
    expect(ERROR_CODE.REQUEST_NOT_FOUND).toBeLessThan(50000);
    // 履约 5xxxx
    expect(ERROR_CODE.CONTRACT_NOT_FOUND).toBeGreaterThanOrEqual(50000);
    expect(ERROR_CODE.CONTRACT_NOT_FOUND).toBeLessThan(60000);
    // AI 6xxxx
    expect(ERROR_CODE.AI_LLM_NOT_CONFIGURED).toBeGreaterThanOrEqual(60000);
    expect(ERROR_CODE.AI_LLM_NOT_CONFIGURED).toBeLessThan(70000);
  });

  it('每个错误码都有中文提示', () => {
    Object.values(ERROR_CODE).forEach((code) => {
      if (code === ERROR_CODE.SUCCESS) return;
      expect(ERROR_MESSAGE[code]).toBeTruthy();
    });
  });
});

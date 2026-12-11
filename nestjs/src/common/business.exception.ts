import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_CODE } from './error-code';

/**
 * 业务异常：Service 层校验不通过时抛出，
 * 由全局异常过滤器转成 { code, message, data } 结构。
 *
 * code 使用统一错误码（见 common/error-code.ts），前端可据此做业务分支。
 */
export class BusinessException extends HttpException {
  constructor(
    message: string,
    code: number = ERROR_CODE.OPERATION_FAILED,
    status: number = HttpStatus.BAD_REQUEST,
  ) {
    super({ code, message, data: null }, status);
  }
}

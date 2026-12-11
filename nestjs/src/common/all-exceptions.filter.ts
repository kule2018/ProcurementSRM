import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ERROR_CODE, ERROR_MESSAGE } from './error-code';

/**
 * 全局异常过滤器：把各类异常统一成 { code, message, data }
 *
 * - 业务异常（BusinessException）直接取它的 code 与 message
 * - 参数校验异常（ValidationPipe）转成 PARAM_INVALID
 * - HTTP 状态码映射到对应业务错误码
 * - 兜底 500 用 UNKNOWN_ERROR，详细堆栈只写日志不外泄
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: number = ERROR_CODE.UNKNOWN_ERROR;
    let message = ERROR_MESSAGE[ERROR_CODE.UNKNOWN_ERROR];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
        code = this.codeFromStatus(status);
      } else if (body && typeof body === 'object') {
        const b = body as any;

        // 业务异常自带错误码
        if (typeof b.code === 'number') {
          code = b.code;
          message = Array.isArray(b.message)
            ? b.message.join('；')
            : b.message ?? ERROR_MESSAGE[code] ?? message;
        } else if (Array.isArray(b.message)) {
          // class-validator 的校验错误
          code = ERROR_CODE.PARAM_INVALID;
          message = b.message.join('；');
        } else {
          message = b.message ?? ERROR_MESSAGE[code] ?? message;
          code = this.codeFromStatus(status);
        }
      }
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} -> [${code}] ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(`${request.method} ${request.url} -> [${code}] ${message}`);
    }

    response.status(status).json({ code, message, data: null });
  }

  /** HTTP 状态码 → 默认业务错误码 */
  private codeFromStatus(status: number): number {
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return ERROR_CODE.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ERROR_CODE.PERMISSION_DENIED;
      case HttpStatus.NOT_FOUND:
        return ERROR_CODE.RESOURCE_NOT_FOUND;
      case HttpStatus.BAD_REQUEST:
        return ERROR_CODE.PARAM_INVALID;
      case HttpStatus.CONFLICT:
        return ERROR_CODE.CONCURRENT_CONFLICT;
      default:
        return status >= 500
          ? ERROR_CODE.UNKNOWN_ERROR
          : ERROR_CODE.OPERATION_FAILED;
    }
  }
}

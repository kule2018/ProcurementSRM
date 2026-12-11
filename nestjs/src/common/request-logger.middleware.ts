import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { MetricsController } from './metrics.controller';

/**
 * 全局请求日志中间件：记录每个请求的方法、路径、状态码与耗时。
 * 超过 1 秒的请求用 warn 级别，方便排查慢接口。
 */
@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    const { method, originalUrl } = req;

    res.on('finish', () => {
      const cost = Date.now() - start;
      const status = res.statusCode;
      MetricsController.count(status);

      const user = (req as any).user;
      const who = user ? `${user.username}(${user.userId})` : '匿名';
      const line = `${method} ${originalUrl} ${status} ${cost}ms [${who}]`;

      if (status >= 500) {
        this.logger.error(line);
      } else if (cost > 1000) {
        this.logger.warn(line);
      } else {
        this.logger.log(line);
      }
    });

    next();
  }
}

import { SetMetadata } from '@nestjs/common';

/** 跳过限流与防重放的元数据 key */
export const SKIP_RATE_LIMIT = 'skipRateLimit';

/**
 * 跳过接口限流与防重放校验。
 *
 * 典型使用场景：
 * - 健康检查（`/health`）—— 探针每秒都在打，不能被限流；
 * - 登录接口 —— 登录本身就有独立的失败锁定策略，
 *   再叠加防重放会导致用户改一次密码后重试被拒；
 * - 签名下载接口 —— 已带签名，不需要再限流。
 */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT, true);

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmBizTimeline } from './entities/srm-biz-timeline.entity';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 单据时间线服务（D3）。
 *
 * 任何单据的状态变更都应该在这里留一条记录，
 * 前端「单据详情」页直接按时间线渲染，用户能看到完整流转过程：
 * 谁在什么时候提交、审批、驳回、转办，意见是什么。
 *
 * 留痕失败**不能阻断业务**，所以所有写操作都吞异常只记日志。
 */
@Injectable()
export class TimelineService {
  private readonly logger = new Logger('Timeline');

  constructor(
    @InjectRepository(SrmBizTimeline)
    private readonly repo: Repository<SrmBizTimeline>,
  ) {}

  /** 记一条时间线 */
  async record(params: {
    bizType: string;
    bizId: number;
    bizNo?: string;
    nodeCode?: string;
    nodeName?: string;
    action: string;
    actionName?: string;
    fromStatus?: string;
    toStatus?: string;
    operatorId?: number;
    operatorName?: string;
    opinion?: string;
    attachUserIds?: number[];
    extra?: any;
  }) {
    try {
      await this.repo.save(
        this.repo.create({
          bizType: params.bizType,
          bizId: params.bizId,
          bizNo: params.bizNo ?? null,
          nodeCode: params.nodeCode ?? null,
          nodeName: params.nodeName ?? null,
          action: params.action,
          actionName: params.actionName ?? this.actionName(params.action),
          fromStatus: params.fromStatus ?? null,
          toStatus: params.toStatus ?? null,
          operatorId: params.operatorId ?? null,
          operatorName: params.operatorName ?? null,
          opinion: params.opinion ?? null,
          attachUserIds: params.attachUserIds?.length
            ? params.attachUserIds.join(',')
            : null,
          extra: params.extra ? JSON.stringify(params.extra) : null,
        }),
      );
    } catch (e) {
      this.logger.warn(`写时间线失败：${(e as Error).message}`);
    }
  }

  /** 用登录用户身份记一条 */
  async recordByUser(
    user: LoginUser | undefined,
    params: Parameters<TimelineService['record']>[0],
  ) {
    await this.record({
      ...params,
      operatorId: params.operatorId ?? user?.userId,
      operatorName: params.operatorName ?? user?.nickname,
    });
  }

  /** 查某单据的完整时间线 */
  async list(bizType: string, bizId: number) {
    const rows = await this.repo.find({
      where: { bizType, bizId },
      order: { id: 'ASC' },
    });
    return rows.map((r) => ({
      ...r,
      extra: r.extra ? this.safeParse(r.extra) : null,
      attachUserIds: r.attachUserIds
        ? r.attachUserIds.split(',').map(Number).filter(Boolean)
        : [],
    }));
  }

  /** 查某用户最近的操作留痕 */
  async myActions(userId: number, limit = 50) {
    return this.repo.find({
      where: { operatorId: userId },
      order: { id: 'DESC' },
      take: limit,
    });
  }

  private actionName(action: string): string {
    const map: Record<string, string> = {
      CREATE: '创建',
      UPDATE: '修改',
      DELETE: '删除',
      SUBMIT: '提交',
      APPROVE: '审批通过',
      REJECT: '驳回',
      RETURN: '退回',
      TRANSFER: '转办',
      ADDSIGN: '加签',
      WITHDRAW: '撤回',
      RECEIVE: '收货',
      RETURN_GOODS: '退货',
      PAY: '付款',
      AWARD: '定标',
      AWARD_BID: '竞价',
      CONFIRM: '确认',
      DISPUTE: '提出异议',
      PUBLISH: '发布',
      CLOSE: '关闭',
      QUALITY: '质量异常',
      MATCH: '三单匹配',
    };
    return map[action] ?? action;
  }

  private safeParse(text: string): any {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}

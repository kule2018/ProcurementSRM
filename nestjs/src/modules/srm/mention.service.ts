import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SysUser } from '../system/entities/sys-user.entity';
import { NotificationService } from '../system/notification.service';

/**
 * 审批意见 @ 提醒（D6）。
 *
 * 审批意见里可以写 `@张三 @李四` 来提醒相关人。
 * 规则：
 * - 匹配用户昵称、用户名（不区分大小写），也支持 `@userId` 形式；
 * - 同一个人被 @ 多次只提醒一次；
 * - 被 @ 的人即使不参与审批也能收到通知；
 * - 提醒内容带上下文（单据号 + 意见摘要），能直接点进去处理。
 */
@Injectable()
export class MentionService {
  private readonly logger = new Logger('Mention');

  constructor(
    @InjectRepository(SysUser)
    private readonly userRepo: Repository<SysUser>,
    private readonly notification: NotificationService,
  ) {}

  /**
   * 从文本中解析被 @ 的用户。
   *
   * @returns 用户 id 列表
   */
  async parse(text?: string): Promise<{ ids: number[]; names: string[] }> {
    if (!text) return { ids: [], names: [] };
    const matches = [...text.matchAll(/@([^\s@,，。；;：:！!？?]+)/g)];
    if (!matches.length) return { ids: [], names: [] };

    const tokens = matches.map((m) => m[1]).filter(Boolean);
    if (!tokens.length) return { ids: [], names: [] };

    // 数字 token 视为用户 id
    const numericIds = tokens
      .filter((t) => /^\d+$/.test(t))
      .map((t) => Number(t))
      .filter((n) => n > 0);

    // 其余按昵称/用户名匹配
    const names = tokens.filter((t) => !/^\d+$/.test(t));
    let matched: SysUser[] = [];
    if (names.length) {
      matched = await this.userRepo
        .createQueryBuilder('u')
        .where('u.status = 1')
        .andWhere(
          names
            .map((_, idx) => `(u.nickname = :n${idx} OR u.username = :n${idx})`)
            .join(' OR '),
          names.reduce((acc, n, idx) => {
            acc[`n${idx}`] = n;
            return acc;
          }, {} as Record<string, string>),
        )
        .getMany();
    }

    const ids = Array.from(
      new Set([...numericIds, ...matched.map((u) => Number(u.id))]),
    ).filter((n) => Number.isInteger(n) && n > 0);

    const namesOut = matched.map((u) => u.nickname);

    return { ids, names: namesOut };
  }

  /**
   * 发送 @ 提醒。
   *
   * @param text       含 @ 的文本（审批意见）
   * @param context    上下文（单据号、环节、操作人）
   * @param excludeUserIds 需要排除的人（比如自己 @ 自己）
   */
  async notifyMentioned(
    text: string | undefined,
    context: {
      bizType?: string;
      bizId?: number;
      bizNo?: string;
      nodeName?: string;
      operatorName?: string;
      title?: string;
    },
    excludeUserIds: number[] = [],
  ): Promise<number> {
    try {
      const { ids } = await this.parse(text);
      const targets = ids.filter((id) => !excludeUserIds.includes(id));
      if (!targets.length) return 0;

      const title = context.title ?? '有人在审批意见中提到了你';
      const content = [
        context.operatorName ? `${context.operatorName} 在审批意见中 @了你` : '有人在审批意见中 @了你',
        context.bizNo ? `单据：${context.bizNo}` : '',
        context.nodeName ? `环节：${context.nodeName}` : '',
        text ? `意见：${text.slice(0, 200)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      await this.notification.sendMany(targets, {
        title,
        content,
        type: 'MENTION',
        bizType: context.bizType ?? null,
        bizId: context.bizId ?? null,
        bizNo: context.bizNo ?? null,
      });

      this.logger.log(`已提醒 ${targets.length} 人`);
      return targets.length;
    } catch (e) {
      this.logger.warn(`发送 @ 提醒失败：${(e as Error).message}`);
      return 0;
    }
  }
}

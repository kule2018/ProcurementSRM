import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmFlowDefinition } from './entities/srm-flow-definition.entity';
import { SrmFlowNode } from './entities/srm-flow-node.entity';
import { SrmFlowInstance } from './entities/srm-flow-instance.entity';
import { SrmFlowTask } from './entities/srm-flow-task.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SysUser } from '../system/entities/sys-user.entity';
import { SysRole } from '../system/entities/sys-role.entity';
import { SysUserRole } from '../system/entities/sys-user-role.entity';
import { SysRoleMenu } from '../system/entities/sys-role-menu.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { NotificationService } from '../system/notification.service';
import { TimelineService } from './timeline.service';
import { MentionService } from './mention.service';

/** 流程匹配规则 */
interface FlowMatchRule {
  minAmount?: number;
  maxAmount?: number;
  deptIds?: number[];
  categoryIds?: number[];
  supplierLevels?: string[];
}

/**
 * 可配置审批流引擎（C1 / C2 / C3）。
 *
 * 设计要点：
 * 1. **流程匹配**：按业务类型 + 金额/部门/品类/供应商等级匹配流程定义，
 *    多条命中时取优先级最高的；没有命中则走默认流程。
 * 2. **节点解析**：节点审批人支持 指定用户 / 指定角色 / 部门主管 /
 *    按供应商等级 / 按金额区间。
 * 3. **实例与任务**：每次提交生成一条实例 + 首节点的任务；
 *    审批通过后自动推进到下一节点。
 * 4. **退回**：支持「退回上一节点」（C3），驳回与退回语义不同 —— 驳回终止流程，退回回到上一环节。
 * 5. **转办 / 加签**：任务级别支持（C2）。
 */
@Injectable()
export class FlowEngineService {
  private readonly logger = new Logger('FlowEngine');

  constructor(
    @InjectRepository(SrmFlowDefinition)
    private readonly definitionRepo: Repository<SrmFlowDefinition>,
    @InjectRepository(SrmFlowNode)
    private readonly nodeRepo: Repository<SrmFlowNode>,
    @InjectRepository(SrmFlowInstance)
    private readonly instanceRepo: Repository<SrmFlowInstance>,
    @InjectRepository(SrmFlowTask)
    private readonly taskRepo: Repository<SrmFlowTask>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SysUser)
    private readonly userRepo: Repository<SysUser>,
    @InjectRepository(SysRole)
    private readonly roleRepo: Repository<SysRole>,
    @InjectRepository(SysUserRole)
    private readonly userRoleRepo: Repository<SysUserRole>,
    @InjectRepository(SysRoleMenu)
    private readonly roleMenuRepo: Repository<SysRoleMenu>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
    private readonly timeline: TimelineService,
    private readonly mention: MentionService,
  ) {}

  // ---------------------------------------------------------------
  // 一、流程定义管理
  // ---------------------------------------------------------------

  async listDefinitions(query: { bizType?: string; status?: number }) {
    const qb = this.definitionRepo.createQueryBuilder('f');
    if (query.bizType) qb.andWhere('f.bizType = :bizType', { bizType: query.bizType });
    if (query.status !== undefined) {
      qb.andWhere('f.status = :status', { status: query.status });
    }
    return qb.orderBy('f.bizType', 'ASC').addOrderBy('f.priority', 'DESC').getMany();
  }

  async definitionDetail(id: number) {
    const def = await this.definitionRepo.findOne({ where: { id } });
    if (!def) throw new NotFoundException('审批流定义不存在');
    const nodes = await this.nodeRepo.find({
      where: { flowId: id },
      order: { orderNo: 'ASC' },
    });
    return { ...def, nodes };
  }

  async saveDefinition(data: any) {
    if (data.id) {
      const def = await this.definitionRepo.findOne({ where: { id: data.id } });
      if (!def) throw new NotFoundException('审批流定义不存在');
      await this.definitionRepo.save({ ...def, ...data });
      if (Array.isArray(data.nodes)) {
        await this.saveNodes(def.id, data.nodes);
      }
      return this.definitionDetail(def.id);
    }
    const def = await this.definitionRepo.save(
      this.definitionRepo.create({
        flowCode: data.flowCode,
        flowName: data.flowName,
        bizType: data.bizType,
        matchRule: data.matchRule ? JSON.stringify(data.matchRule) : null,
        priority: data.priority ?? 0,
        version: data.version ?? 1,
        isDefault: data.isDefault ? 1 : 0,
        status: data.status ?? 1,
        remark: data.remark ?? null,
      }),
    );
    if (Array.isArray(data.nodes)) {
      await this.saveNodes(def.id, data.nodes);
    }
    return this.definitionDetail(def.id);
  }

  async removeDefinition(id: number) {
    const def = await this.definitionRepo.findOne({ where: { id } });
    if (!def) throw new NotFoundException('审批流定义不存在');
    await this.nodeRepo.softDelete({ flowId: id });
    await this.definitionRepo.softDelete(id);
  }

  /** 批量写入流程节点（整组覆盖） */
  private async saveNodes(flowId: number, nodes: any[]) {
    await this.nodeRepo.softDelete({ flowId });
    const rows = nodes.map((n, idx) =>
      this.nodeRepo.create({
        flowId,
        nodeCode: n.nodeCode ?? `NODE_${idx + 1}`,
        nodeName: n.nodeName ?? `节点${idx + 1}`,
        nodeType: n.nodeType ?? 'APPROVAL',
        orderNo: n.orderNo ?? idx + 1,
        approverType: n.approverType ?? 'ROLE',
        approverIds: n.approverIds ?? null,
        approverRoleCodes: n.approverRoleCodes ?? null,
        supplierLevels: n.supplierLevels ?? null,
        minAmount: n.minAmount ?? null,
        maxAmount: n.maxAmount ?? null,
        allowDelegate: n.allowDelegate === false ? 0 : 1,
        allowAddSign: n.allowAddSign === false ? 0 : 1,
        timeoutHours: n.timeoutHours ?? null,
        timeoutAction: n.timeoutAction ?? null,
        remark: n.remark ?? null,
      }),
    );
    if (rows.length) await this.nodeRepo.save(rows);
  }

  // ---------------------------------------------------------------
  // 二、发起流程
  // ---------------------------------------------------------------

  /**
   * 发起一条审批流。
   *
   * @param bizType 业务类型 REQUEST/CONTRACT/ORDER/...
   * @param bizId   业务主键
   * @param bizNo   业务单号
   * @param amount  业务金额（用于金额分级）
   * @param context 额外上下文（deptId、categoryId、supplierId）
   */
  async start(
    bizType: string,
    bizId: number,
    bizNo: string,
    amount: number | undefined,
    context: { deptId?: number; categoryId?: number; supplierId?: number } = {},
    user?: LoginUser,
  ) {
    const flow = await this.matchFlow(bizType, amount, context);
    const nodes = await this.nodeRepo.find({
      where: { flowId: flow.id },
      order: { orderNo: 'ASC' },
    });
    if (!nodes.length) {
      throw new BusinessException(
        `审批流「${flow.flowName}」没有配置节点，无法发起审批`,
      );
    }

    const instanceNo = await this.noGen.generate(
      NO_PREFIX.FLOW_INSTANCE,
      'srm_flow_instance',
      'instance_no',
    );

    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.save(
        SrmFlowInstance,
        manager.create(SrmFlowInstance, {
          instanceNo,
          flowId: flow.id,
          bizType,
          bizId,
          bizNo,
          bizAmount: amount ?? null,
          status: 'RUNNING',
          submitUserId: user?.userId ?? null,
          submitUserName: user?.nickname ?? null,
          submitTime: new Date(),
        }),
      );

      // 找到第一个需要实际审批的节点（抄送/通知节点直接跳过）
      let target = await this.resolveNextNode(nodes, 0, amount, context);
      let orderNo = target ? target.orderNo : nodes[nodes.length - 1].orderNo;

      if (target) {
        const approvers = await this.resolveApprovers(target, context);
        if (!approvers.length) {
          throw new BusinessException(
            `审批节点「${target.nodeName}」没有解析到审批人，请检查流程配置`,
          );
        }
        await manager.save(
          SrmFlowTask,
          approvers.map((a) =>
            manager.create(SrmFlowTask, {
              instanceId: instance.id,
              nodeId: target.id,
              nodeCode: target.nodeCode,
              nodeName: target.nodeName,
              orderNo: target.orderNo,
              approverId: a.id,
              approverName: a.nickname,
              status: 'PENDING',
              timeoutAt: target.timeoutHours
                ? new Date(Date.now() + target.timeoutHours * 3600 * 1000)
                : null,
            }),
          ),
        );
        await manager.update(SrmFlowInstance, instance.id, {
          currentNodeId: target.id,
          currentNodeCode: target.nodeCode,
          currentNodeName: target.nodeName,
        });
      }

      // 通知审批人
      if (target) {
        const approvers = await this.resolveApprovers(target, context);
        for (const a of approvers) {
          await this.notification.send({
            userId: a.id,
            title: `待审批：${bizNo}`,
            content: `${user?.nickname ?? '系统'} 提交了「${bizNo}」，当前环节：${target.nodeName}，请及时处理。`,
            type: 'APPROVE',
            bizType,
            bizId,
            bizNo,
          });
        }
      }

      return this.instanceDetail(instance.id);
    });
  }

  // ---------------------------------------------------------------
  // 三、审批动作
  // ---------------------------------------------------------------

  /**
   * 审批通过，推进到下一节点；没有下一节点则流程结束。
   */
  async approve(
    instanceId: number,
    userId: number,
    opinion?: string,
  ) {
    const instance = await this.instanceRepo.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('审批实例不存在');
    if (instance.status !== 'RUNNING') {
      throw new BusinessException('该审批流程已经结束');
    }

    // 校验当前任务确实属于该用户
    const task = await this.taskRepo.findOne({
      where: { instanceId, approverId: userId, status: 'PENDING' },
    });
    if (!task) {
      throw new BusinessException('当前没有待你处理的审批任务');
    }

    const nodes = await this.nodeRepo.find({
      where: { flowId: instance.flowId },
      order: { orderNo: 'ASC' },
    });

    const context = await this.loadContext(instance);
    const next = await this.resolveNextNode(nodes, task.orderNo, instance.bizAmount, context);

    await this.taskRepo.update(
      { id: task.id, status: 'PENDING' },
      { status: 'APPROVED', opinion: opinion ?? null, actionTime: new Date() },
    );

    // D3：留痕
    await this.timeline.record({
      bizType: instance.bizType,
      bizId: instance.bizId,
      bizNo: instance.bizNo,
      nodeCode: task.nodeCode,
      nodeName: task.nodeName,
      action: 'APPROVE',
      fromStatus: instance.status,
      toStatus: 'RUNNING',
      operatorId: userId,
      operatorName: task.approverName,
      opinion,
    });

    // D6：审批意见里的 @ 提醒
    await this.mention.notifyMentioned(
      opinion,
      {
        bizType: instance.bizType,
        bizId: instance.bizId,
        bizNo: instance.bizNo,
        nodeName: task.nodeName,
        operatorName: task.approverName,
        title: `审批意见提醒：${instance.bizNo}`,
      },
      [userId],
    );

    if (!next) {
      // 流程结束
      await this.instanceRepo.update(
        { id: instanceId, status: 'RUNNING' },
        { status: 'APPROVED', finishTime: new Date(), currentNodeId: null },
      );
      await this.notifySubmitter(instance, 'APPROVED', opinion);
      return this.instanceDetail(instanceId);
    }

    // 推进到下一节点
    const approvers = await this.resolveApprovers(next, context);
    if (!approvers.length) {
      throw new BusinessException(
        `审批节点「${next.nodeName}」没有解析到审批人，请检查流程配置`,
      );
    }
    await this.taskRepo.save(
      approvers.map((a) =>
        this.taskRepo.create({
          instanceId,
          nodeId: next.id,
          nodeCode: next.nodeCode,
          nodeName: next.nodeName,
          orderNo: next.orderNo,
          approverId: a.id,
          approverName: a.nickname,
          status: 'PENDING',
          timeoutAt: next.timeoutHours
            ? new Date(Date.now() + next.timeoutHours * 3600 * 1000)
            : null,
        }),
      ),
    );
    await this.instanceRepo.update(instanceId, {
      currentNodeId: next.id,
      currentNodeCode: next.nodeCode,
      currentNodeName: next.nodeName,
    });
    for (const a of approvers) {
      await this.notification.send({
        userId: a.id,
        title: `待审批：${instance.bizNo}`,
        content: `「${instance.bizNo}」已流转到环节：${next.nodeName}，请及时处理。`,
        type: 'APPROVE',
        bizType: instance.bizType,
        bizId: instance.bizId,
        bizNo: instance.bizNo,
      });
    }
    return this.instanceDetail(instanceId);
  }

  /**
   * 驳回：终止流程，回到发起人修改。
   */
  async reject(instanceId: number, userId: number, opinion?: string) {
    const instance = await this.instanceRepo.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('审批实例不存在');
    if (instance.status !== 'RUNNING') {
      throw new BusinessException('该审批流程已经结束');
    }
    const task = await this.taskRepo.findOne({
      where: { instanceId, approverId: userId, status: 'PENDING' },
    });
    if (!task) {
      throw new BusinessException('当前没有待你处理的审批任务');
    }
    if (!opinion) {
      throw new BusinessException('驳回必须填写意见');
    }

    await this.taskRepo.update(
      { id: task.id, status: 'PENDING' },
      { status: 'REJECTED', opinion, actionTime: new Date() },
    );
    await this.instanceRepo.update(
      { id: instanceId, status: 'RUNNING' },
      { status: 'REJECTED', finishTime: new Date() },
    );
    // 同实例下剩余待办一并取消
    await this.taskRepo.update(
      { instanceId, status: 'PENDING' },
      { status: 'CANCELLED' },
    );
    await this.timeline.record({
      bizType: instance.bizType,
      bizId: instance.bizId,
      bizNo: instance.bizNo,
      nodeCode: task.nodeCode,
      nodeName: task.nodeName,
      action: 'REJECT',
      fromStatus: 'RUNNING',
      toStatus: 'REJECTED',
      operatorId: userId,
      operatorName: task.approverName,
      opinion,
    });
    await this.mention.notifyMentioned(
      opinion,
      {
        bizType: instance.bizType,
        bizId: instance.bizId,
        bizNo: instance.bizNo,
        nodeName: task.nodeName,
        operatorName: task.approverName,
        title: `驳回意见提醒：${instance.bizNo}`,
      },
      [userId],
    );
    await this.notifySubmitter(instance, 'REJECTED', opinion);
    return this.instanceDetail(instanceId);
  }

  /**
   * 退回上一节点（C3）。
   * 与驳回的区别：流程不结束，而是把当前任务标记为 RETURNED，
   * 重新生成上一节点的任务。
   */
  async returnToPrevious(instanceId: number, userId: number, opinion?: string) {
    const instance = await this.instanceRepo.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('审批实例不存在');
    if (instance.status !== 'RUNNING') {
      throw new BusinessException('该审批流程已经结束');
    }
    const task = await this.taskRepo.findOne({
      where: { instanceId, approverId: userId, status: 'PENDING' },
    });
    if (!task) {
      throw new BusinessException('当前没有待你处理的审批任务');
    }

    const nodes = await this.nodeRepo.find({
      where: { flowId: instance.flowId },
      order: { orderNo: 'ASC' },
    });
    const prev = nodes.filter((n) => n.orderNo < task.orderNo).pop();
    if (!prev) {
      throw new BusinessException('已经是第一个环节，无法再退回，只能驳回');
    }

    await this.taskRepo.update(
      { id: task.id, status: 'PENDING' },
      { status: 'RETURNED', opinion: opinion ?? null, actionTime: new Date() },
    );
    await this.timeline.record({
      bizType: instance.bizType,
      bizId: instance.bizId,
      bizNo: instance.bizNo,
      nodeCode: task.nodeCode,
      nodeName: task.nodeName,
      action: 'RETURN',
      fromStatus: 'RUNNING',
      toStatus: 'RUNNING',
      operatorId: userId,
      operatorName: task.approverName,
      opinion,
    });

    const context = await this.loadContext(instance);
    const approvers = await this.resolveApprovers(prev, context);
    await this.taskRepo.save(
      approvers.map((a) =>
        this.taskRepo.create({
          instanceId,
          nodeId: prev.id,
          nodeCode: prev.nodeCode,
          nodeName: prev.nodeName,
          orderNo: prev.orderNo,
          approverId: a.id,
          approverName: a.nickname,
          status: 'PENDING',
          timeoutAt: prev.timeoutHours
            ? new Date(Date.now() + prev.timeoutHours * 3600 * 1000)
            : null,
        }),
      ),
    );
    await this.instanceRepo.update(instanceId, {
      currentNodeId: prev.id,
      currentNodeCode: prev.nodeCode,
      currentNodeName: prev.nodeName,
    });
    for (const a of approvers) {
      await this.notification.send({
        userId: a.id,
        title: `审批已退回：${instance.bizNo}`,
        content: `「${instance.bizNo}」被退回到环节：${prev.nodeName}。${opinion ?? ''}`,
        type: 'APPROVE',
        bizType: instance.bizType,
        bizId: instance.bizId,
        bizNo: instance.bizNo,
      });
    }
    return this.instanceDetail(instanceId);
  }

  /**
   * 转办（C2）：把待办转给另一个人。
   */
  async transfer(taskId: number, userId: number, toUserId: number, remark?: string) {
    const task = await this.taskRepo.findOne({
      where: { id: taskId, approverId: userId, status: 'PENDING' },
    });
    if (!task) {
      throw new BusinessException('当前没有待你处理的审批任务');
    }
    const target = await this.userRepo.findOne({ where: { id: toUserId } });
    if (!target) throw new BusinessException('被转办人不存在');
    if (target.status !== 1) throw new BusinessException('被转办人账号已停用');

    await this.taskRepo.update(
      { id: taskId, status: 'PENDING' },
      {
        status: 'TRANSFERRED',
        opinion: remark ?? null,
        actionTime: new Date(),
        delegateFromId: userId,
        delegateToId: toUserId,
      },
    );
    await this.taskRepo.save(
      this.taskRepo.create({
        instanceId: task.instanceId,
        nodeId: task.nodeId,
        nodeCode: task.nodeCode,
        nodeName: task.nodeName,
        orderNo: task.orderNo,
        approverId: target.id,
        approverName: target.nickname,
        status: 'PENDING',
      }),
    );
    await this.notification.send({
      userId: target.id,
      title: `转办待办：${task.nodeName}`,
      content: `有一条「${task.nodeName}」的审批任务转办给你。${remark ?? ''}`,
      type: 'APPROVE',
      bizType: 'FLOW',
      bizId: task.instanceId,
    });
    return this.instanceDetail(task.instanceId);
  }

  /**
   * 加签（C2）：在当前节点前或后插入额外审批人。
   */
  async addSign(
    taskId: number,
    userId: number,
    toUserIds: number[],
    addSignType: 'BEFORE' | 'AFTER' = 'BEFORE',
    remark?: string,
  ) {
    const task = await this.taskRepo.findOne({
      where: { id: taskId, approverId: userId, status: 'PENDING' },
    });
    if (!task) {
      throw new BusinessException('当前没有待你处理的审批任务');
    }
    if (!toUserIds?.length) {
      throw new BusinessException('请选择加签人');
    }
    const targets = await this.userRepo
      .createQueryBuilder('u')
      .where('u.id IN (:...ids)', { ids: toUserIds })
      .andWhere('u.status = 1')
      .getMany();
    if (!targets.length) throw new BusinessException('加签人不存在或已停用');

    // 加签人先处理：原任务挂起
    if (addSignType === 'BEFORE') {
      await this.taskRepo.update(
        { id: taskId, status: 'PENDING' },
        { status: 'ADD_SIGN', opinion: remark ?? null },
      );
    }
    for (const t of targets) {
      await this.taskRepo.save(
        this.taskRepo.create({
          instanceId: task.instanceId,
          nodeId: task.nodeId,
          nodeCode: task.nodeCode,
          nodeName: task.nodeName,
          orderNo: task.orderNo,
          approverId: t.id,
          approverName: t.nickname,
          status: 'PENDING',
          addSignType,
        }),
      );
      await this.notification.send({
        userId: t.id,
        title: `加签待办：${task.nodeName}`,
        content: `有一条「${task.nodeName}」的审批任务加签给你。${remark ?? ''}`,
        type: 'APPROVE',
        bizType: 'FLOW',
        bizId: task.instanceId,
      });
    }
    return this.instanceDetail(task.instanceId);
  }

  // ---------------------------------------------------------------
  // 四、查询
  // ---------------------------------------------------------------

  async instanceDetail(id: number) {
    const instance = await this.instanceRepo.findOne({ where: { id } });
    if (!instance) throw new NotFoundException('审批实例不存在');
    const tasks = await this.taskRepo.find({
      where: { instanceId: id },
      order: { orderNo: 'ASC', id: 'ASC' },
    });
    return { ...instance, tasks };
  }

  /** 我发起的 */
  async mySubmitted(userId: number, query: { page?: number; pageSize?: number }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const [list, total] = await this.instanceRepo
      .createQueryBuilder('i')
      .where('i.submitUserId = :uid', { uid: userId })
      .orderBy('i.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 待我审批 */
  async myPending(userId: number, query: { page?: number; pageSize?: number }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const [list, total] = await this.taskRepo
      .createQueryBuilder('t')
      .leftJoin(SrmFlowInstance, 'i', 'i.id = t.instanceId')
      .where('t.approverId = :uid', { uid: userId })
      .andWhere('t.status = :status', { status: 'PENDING' })
      .andWhere('i.status = :istatus', { istatus: 'RUNNING' })
      .orderBy('t.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 我处理过的（含已通过/驳回/退回） */
  async myHandled(userId: number, query: { page?: number; pageSize?: number }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const [list, total] = await this.taskRepo
      .createQueryBuilder('t')
      .where('t.approverId = :uid', { uid: userId })
      .andWhere('t.status != :status', { status: 'PENDING' })
      .orderBy('t.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 流程全景：某业务单据的所有审批记录 */
  async byBiz(bizType: string, bizId: number) {
    const instance = await this.instanceRepo.findOne({
      where: { bizType, bizId },
      order: { id: 'DESC' },
    });
    if (!instance) return null;
    return this.instanceDetail(instance.id);
  }

  // ---------------------------------------------------------------
  // 五、内部方法
  // ---------------------------------------------------------------

  /** 匹配流程定义 */
  private async matchFlow(
    bizType: string,
    amount: number | undefined,
    context: { deptId?: number; categoryId?: number; supplierId?: number },
  ) {
    const defs = await this.definitionRepo.find({
      where: { bizType, status: 1 },
      order: { priority: 'DESC' },
    });
    if (!defs.length) {
      throw new BusinessException(
        `业务类型「${bizType}」没有配置可用的审批流，请先在流程管理里配置`,
      );
    }

    const supplierLevel = context.supplierId
      ? (await this.supplierRepo.findOne({ where: { id: context.supplierId } }))?.level
      : undefined;

    for (const def of defs) {
      if (def.isDefault) {
        // 默认流程兜底，但只在没有更精确的匹配时用
        continue;
      }
      const rule = this.parseRule(def.matchRule);
      if (!rule) continue;
      if (this.ruleMatch(rule, amount, context, supplierLevel)) {
        return def;
      }
    }

    const fallback = defs.find((d) => d.isDefault) ?? defs[0];
    return fallback;
  }

  private parseRule(json?: string | null): FlowMatchRule | null {
    if (!json) return null;
    try {
      return JSON.parse(json) as FlowMatchRule;
    } catch {
      return null;
    }
  }

  private ruleMatch(
    rule: FlowMatchRule,
    amount: number | undefined,
    context: { deptId?: number; categoryId?: number; supplierId?: number },
    supplierLevel?: string,
  ): boolean {
    if (rule.minAmount !== undefined) {
      if (amount === undefined || amount < rule.minAmount) return false;
    }
    if (rule.maxAmount !== undefined) {
      if (amount === undefined || amount > rule.maxAmount) return false;
    }
    if (rule.deptIds?.length) {
      if (!context.deptId || !rule.deptIds.includes(context.deptId)) return false;
    }
    if (rule.categoryIds?.length) {
      if (!context.categoryId || !rule.categoryIds.includes(context.categoryId)) {
        return false;
      }
    }
    if (rule.supplierLevels?.length) {
      if (!supplierLevel || !rule.supplierLevels.includes(supplierLevel)) return false;
    }
    return true;
  }

  /**
   * 从给定顺序之后找下一个需要审批的节点。
   * 抄送（CC）与通知（NOTIFY）节点不产生待办，直接跳过。
   */
  private async resolveNextNode(
    nodes: SrmFlowNode[],
    afterOrderNo: number,
    amount: number | undefined,
    context: { deptId?: number; categoryId?: number; supplierId?: number },
  ): Promise<SrmFlowNode | null> {
    for (const node of nodes) {
      if (node.orderNo <= afterOrderNo) continue;
      if (node.nodeType !== 'APPROVAL') continue;
      // 节点自身的金额区间不满足则跳过该节点
      if (node.minAmount !== null && node.minAmount !== undefined) {
        if (amount === undefined || amount < Number(node.minAmount)) continue;
      }
      if (node.maxAmount !== null && node.maxAmount !== undefined) {
        if (amount === undefined || amount > Number(node.maxAmount)) continue;
      }
      // 供应商等级节点
      if (node.approverType === 'SUPPLIER_LEVEL') {
        if (!context.supplierId) continue;
        const supplier = await this.supplierRepo.findOne({
          where: { id: context.supplierId },
        });
        const levels = (node.supplierLevels ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (!supplier || !levels.includes(supplier.level)) continue;
      }
      return node;
    }
    return null;
  }

  /**
   * 解析节点的审批人。
   */
  private async resolveApprovers(
    node: SrmFlowNode,
    context: { deptId?: number; categoryId?: number; supplierId?: number },
  ): Promise<Array<{ id: number; nickname: string }>> {
    switch (node.approverType) {
      case 'USER': {
        const ids = (node.approverIds ?? '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        if (!ids.length) return [];
        return this.userRepo
          .createQueryBuilder('u')
          .where('u.id IN (:...ids)', { ids })
          .andWhere('u.status = 1')
          .getMany()
          .then((rows) => rows.map((u) => ({ id: u.id, nickname: u.nickname })));
      }

      case 'ROLE': {
        const codes = (node.approverRoleCodes ?? node.approverIds ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (!codes.length) return [];
        const roles = await this.roleRepo
          .createQueryBuilder('r')
          .where('r.code IN (:...codes)', { codes })
          .andWhere('r.status = 1')
          .getMany();
        if (!roles.length) return [];
        const roleIds = roles.map((r) => r.id);
        const links = await this.userRoleRepo
          .createQueryBuilder('ur')
          .where('ur.roleId IN (:...roleIds)', { roleIds })
          .getMany();
        const userIds = Array.from(new Set(links.map((l) => l.userId)));
        if (!userIds.length) return [];
        const users = await this.userRepo
          .createQueryBuilder('u')
          .where('u.id IN (:...userIds)', { userIds })
          .andWhere('u.status = 1')
          .getMany();
        return users.map((u) => ({ id: u.id, nickname: u.nickname }));
      }

      case 'DEPT': {
        // 部门主管：取该部门下 is_admin=0 的第一个启用用户作为主管
        if (!context.deptId) return [];
        const users = await this.userRepo
          .createQueryBuilder('u')
          .where('u.deptId = :deptId', { deptId: context.deptId })
          .andWhere('u.status = 1')
          .orderBy('u.id', 'ASC')
          .getMany();
        return users.slice(0, 1).map((u) => ({ id: u.id, nickname: u.nickname }));
      }

      case 'SUPPLIER_LEVEL': {
        // 供应商等级节点：按等级找该供应商的负责人采购员
        if (!context.supplierId) return [];
        const supplier = await this.supplierRepo.findOne({
          where: { id: context.supplierId },
        });
        if (!supplier?.buyerId) return [];
        const buyer = await this.userRepo.findOne({
          where: { id: supplier.buyerId },
        });
        return buyer && buyer.status === 1
          ? [{ id: buyer.id, nickname: buyer.nickname }]
          : [];
      }

      case 'AMOUNT':
        // 金额节点：由 resolveNextNode 的金额区间决定，实际审批人仍按角色
        return this.resolveApprovers(
          { ...node, approverType: 'ROLE' } as SrmFlowNode,
          context,
        );

      default:
        return [];
    }
  }

  /** 载入业务上下文（用于节点解析） */
  private async loadContext(instance: SrmFlowInstance) {
    // 目前上下文主要靠发起时传入，这里按需补齐供应商等级
    const supplierId = await this.findSupplierId(instance);
    return { supplierId };
  }

  /** 从业务单据里找供应商id */
  private async findSupplierId(instance: SrmFlowInstance): Promise<number | undefined> {
    try {
      switch (instance.bizType) {
        case 'ORDER': {
          const row: any = await this.dataSource.query(
            'SELECT supplier_id FROM srm_purchase_order WHERE id = ? LIMIT 1',
            [instance.bizId],
          );
          return row?.[0]?.supplier_id;
        }
        case 'CONTRACT': {
          const row: any = await this.dataSource.query(
            'SELECT supplier_id FROM srm_contract WHERE id = ? LIMIT 1',
            [instance.bizId],
          );
          return row?.[0]?.supplier_id;
        }
        case 'INQUIRY': {
          const row: any = await this.dataSource.query(
            'SELECT award_supplier_id FROM srm_inquiry WHERE id = ? LIMIT 1',
            [instance.bizId],
          );
          return row?.[0]?.award_supplier_id ?? undefined;
        }
        default:
          return undefined;
      }
    } catch {
      return undefined;
    }
  }

  /** 通知发起人审批结果 */
  private async notifySubmitter(
    instance: SrmFlowInstance,
    result: 'APPROVED' | 'REJECTED',
    opinion?: string,
  ) {
    if (!instance.submitUserId) return;
    const title = result === 'APPROVED' ? '审批通过' : '审批驳回';
    const content =
      result === 'APPROVED'
        ? `「${instance.bizNo}」已审批通过。${opinion ?? ''}`
        : `「${instance.bizNo}」被驳回，请修改后重新提交。${opinion ?? ''}`;
    await this.notification.send({
      userId: instance.submitUserId,
      title: `${title}：${instance.bizNo}`,
      content,
      type: 'APPROVE',
      bizType: instance.bizType,
      bizId: instance.bizId,
      bizNo: instance.bizNo,
    });
  }
}

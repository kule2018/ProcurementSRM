import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { ReceiptService } from './receipt.service';

/**
 * 移动端扫码收货（A9）。
 *
 * 场景：仓库收货员拿着扫码枪，逐箱扫描物料条码，系统自动定位到
 * 「哪张订单的哪一行」，累加数量，最后一键提交生成收货单。
 *
 * 支持的条码格式（自动识别）：
 * 1. **物料编码**（如 `MAT-0001`）—— 最常见，扫物料标签；
 * 2. **物料编码 + 数量**（如 `MAT-0001*10`，用 `*` 或 `x` 分隔）；
 * 3. **订单号**（如 `PO20260101000001`）—— 扫单据上的条码，先定位订单；
 * 4. **自定义前缀**（如 `SRM:PO:xxx`）—— 预留扩展。
 *
 * 关键约束：
 * - 只能扫「待发货 / 部分到货」的订单；
 * - 同一物料在同一订单里只累加，不会重复建行；
 * - 累加数量不能超过未收数量；
 * - 提交时复用 ReceiptService.create，保证收货逻辑与 PC 端完全一致。
 */
@Injectable()
export class ScanService {
  constructor(
    @InjectRepository(SrmMaterial)
    private readonly materialRepo: Repository<SrmMaterial>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    private readonly receiptService: ReceiptService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 解析一个扫码内容。
   *
   * @param code    扫码枪输入的原始内容
   * @param orderId 当前收货单关联的订单（可空，空则自动查找唯一匹配订单）
   */
  async parse(code: string, orderId?: number) {
    const text = (code ?? '').trim();
    if (!text) throw new BusinessException('扫码内容为空');

    const parsed = this.splitCode(text);

    // 优先按订单号匹配
    if (parsed.orderNo) {
      const order = await this.orderRepo.findOne({
        where: { orderNo: parsed.orderNo },
      });
      if (!order) throw new NotFoundException(`订单 ${parsed.orderNo} 不存在`);
      return this.buildOrderPayload(order, parsed);
    }

    // 按物料编码匹配
    const material = await this.materialRepo.findOne({
      where: { code: parsed.materialCode },
    });
    if (!material) {
      throw new NotFoundException(`物料编码 ${parsed.materialCode} 不存在`);
    }

    // 找该物料在待收订单中的行
    const targetOrderId = orderId ?? (await this.findOrderForMaterial(material.id));
    if (!targetOrderId) {
      throw new BusinessException(
        `物料「${material.name}」当前没有待收货的订单，无法扫码收货`,
      );
    }
    const order = await this.orderRepo.findOne({ where: { id: targetOrderId } });
    if (!order) throw new NotFoundException('订单不存在');
    return this.buildOrderPayload(order, parsed, material);
  }

  /**
   * 扫码后返回当前订单的收货草稿（含已扫码累加的明细）。
   */
  private async buildOrderPayload(
    order: SrmPurchaseOrder,
    parsed: { materialCode?: string; quantity: number; orderNo?: string },
    material?: SrmMaterial,
  ) {
    if (!['TO_SHIP', 'PARTIAL'].includes(order.status)) {
      throw new BusinessException(
        `订单 ${order.orderNo} 当前状态为「${order.status}」，不可收货`,
      );
    }

    const items = await this.orderItemRepo.find({
      where: { orderId: order.id },
      order: { sort: 'ASC', id: 'ASC' },
    });

    const matched = material
      ? items.find((i) => i.materialId === material.id)
      : undefined;

    if (material && !matched) {
      throw new BusinessException(
        `物料「${material.name}」不在订单 ${order.orderNo} 的明细中`,
      );
    }

    return {
      orderId: order.id,
      orderNo: order.orderNo,
      orderTitle: order.title,
      supplierName: order.supplierName,
      status: order.status,
      scanned: {
        materialId: material?.id ?? null,
        materialCode: material?.code ?? parsed.materialCode ?? null,
        materialName: material?.name ?? null,
        unit: material?.unit ?? null,
        quantity: parsed.quantity,
        orderItemId: matched?.id ?? null,
        remain: matched
          ? Number(matched.quantity) - Number(matched.receivedQty ?? 0)
          : null,
      },
      items: items.map((i) => ({
        orderItemId: i.id,
        materialId: i.materialId,
        materialCode: i.materialCode,
        materialName: i.materialName,
        spec: i.spec,
        unit: i.unit,
        quantity: Number(i.quantity),
        receivedQty: Number(i.receivedQty ?? 0),
        remain: Number(i.quantity) - Number(i.receivedQty ?? 0),
      })),
    };
  }

  /**
   * 提交扫码收货。
   *
   * @param orderId 订单 id
   * @param items   扫码累加后的明细 [{orderItemId, quantity}]
   */
  async submit(
    orderId: number,
    items: Array<{ orderItemId: number; quantity: number }>,
    user: LoginUser,
    remark?: string,
  ) {
    if (!items?.length) {
      throw new BusinessException('没有可提交的收货明细');
    }

    // 合并同一行的多次扫码
    const merged = new Map<number, number>();
    for (const it of items) {
      const id = Number(it.orderItemId);
      merged.set(id, (merged.get(id) ?? 0) + Number(it.quantity ?? 0));
    }
    const payload = Array.from(merged.entries()).map(([orderItemId, quantity]) => ({
      orderItemId,
      quantity,
    }));

    const result = await this.receiptService.create(
      { orderId, items: payload, remark },
      user,
    );
    return { ...result, scannedCount: payload.length };
  }

  /**
   * 扫一个订单号，返回该订单全部待收明细（用于「整单收货」快捷操作）。
   */
  async scanOrder(orderNo: string) {
    const order = await this.orderRepo.findOne({ where: { orderNo } });
    if (!order) throw new NotFoundException(`订单 ${orderNo} 不存在`);
    const items = await this.orderItemRepo.find({
      where: { orderId: order.id },
      order: { sort: 'ASC' },
    });
    return {
      orderId: order.id,
      orderNo: order.orderNo,
      orderTitle: order.title,
      supplierName: order.supplierName,
      status: order.status,
      items: items.map((i) => ({
        orderItemId: i.id,
        materialId: i.materialId,
        materialCode: i.materialCode,
        materialName: i.materialName,
        spec: i.spec,
        unit: i.unit,
        quantity: Number(i.quantity),
        receivedQty: Number(i.receivedQty ?? 0),
        remain: Number(i.quantity) - Number(i.receivedQty ?? 0),
      })),
    };
  }

  /**
   * 拆分扫码内容。
   */
  private splitCode(text: string): {
    materialCode?: string;
    quantity: number;
    orderNo?: string;
  } {
    let raw = text;

    // 去掉前缀协议
    raw = raw.replace(/^SRM[:|]/i, '');

    // 订单号：PO 开头且不含分隔符
    if (/^PO\d{8,}/i.test(raw) && !/[*xX]/.test(raw)) {
      return { orderNo: raw, quantity: 1 };
    }

    // 物料编码 + 数量：MAT-0001*10 或 MAT-0001x10
    const m = raw.match(/^([^*xX]+)[*xX](\d+(?:\.\d+)?)$/);
    if (m) {
      return { materialCode: m[1].trim(), quantity: Number(m[2]) };
    }

    return { materialCode: raw, quantity: 1 };
  }

  /**
   * 找一个包含该物料的待收订单。
   * 多个匹配时返回最近创建的那个，并在结果里提示。
   */
  private async findOrderForMaterial(materialId: number): Promise<number | null> {
    const rows: any[] = await this.dataSource.query(
      `SELECT o.id
         FROM srm_purchase_order o
         JOIN srm_purchase_order_item i ON i.order_id = o.id AND i.deleted IS NULL
        WHERE o.deleted IS NULL
          AND o.status IN ('TO_SHIP','PARTIAL')
          AND i.material_id = ?
        ORDER BY o.id DESC
        LIMIT 2`,
      [materialId],
    );
    if (!rows.length) return null;
    return Number(rows[0].id);
  }
}

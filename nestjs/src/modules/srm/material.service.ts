import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmMaterialCategory } from './entities/srm-material-category.entity';
import { SrmPriceBook } from './entities/srm-price-book.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';

@Injectable()
export class MaterialService {
  constructor(
    @InjectRepository(SrmMaterial) private readonly repo: Repository<SrmMaterial>,
    @InjectRepository(SrmMaterialCategory)
    private readonly categoryRepo: Repository<SrmMaterialCategory>,
    @InjectRepository(SrmPriceBook) private readonly priceRepo: Repository<SrmPriceBook>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
  ) {}

  // ---------------- 物料 ----------------

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    categoryId?: number;
    isKey?: number;
    materialType?: string;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('m').leftJoinAndSelect(
      SrmMaterialCategory,
      'c',
      'c.id = m.categoryId',
    );
    if (query.keyword) {
      qb.andWhere(
        '(m.name LIKE :kw OR m.code LIKE :kw OR m.spec LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.categoryId) qb.andWhere('m.categoryId = :cid', { cid: query.categoryId });
    if (query.isKey !== undefined && query.isKey !== null && query.isKey !== ('' as any)) {
      qb.andWhere('m.isKey = :isKey', { isKey: query.isKey });
    }
    if (query.materialType) {
      qb.andWhere('m.materialType = :mt', { mt: query.materialType });
    }
    const [list, total] = await qb
      .orderBy('m.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 下拉用：全部启用物料 */
  async listAll() {
    return this.repo.find({ order: { name: 'ASC' } });
  }

  async detail(id: number) {
    const material = await this.repo.findOne({ where: { id } });
    if (!material) throw new NotFoundException('物料不存在');
    return material;
  }

  async create(data: Partial<SrmMaterial>) {
    if (!data.code) data.code = await this.nextCode();
    const exists = await this.repo.findOne({ where: { code: data.code } });
    if (exists) throw new BusinessException(`物料编码 ${data.code} 已存在`);
    return this.repo.save(
      this.repo.create({
        ...data,
        materialType: data.materialType ?? 'RAW',
        taxRate: data.taxRate ?? 13,
        isKey: data.isKey ?? 0,
        inspectRequired: data.inspectRequired ?? 0,
      }),
    );
  }

  async update(id: number, data: Partial<SrmMaterial>) {
    const material = await this.repo.findOne({ where: { id } });
    if (!material) throw new NotFoundException('物料不存在');
    if (data.code && data.code !== material.code) {
      const exists = await this.repo.findOne({ where: { code: data.code } });
      if (exists) throw new BusinessException(`物料编码 ${data.code} 已存在`);
    }
    await this.repo.save({ ...material, ...data });
    return this.repo.findOne({ where: { id } });
  }

  async remove(id: number) {
    const material = await this.repo.findOne({ where: { id } });
    if (!material) throw new NotFoundException('物料不存在');
    await this.repo.softDelete(id);
  }

  // ---------------- 分类树 ----------------

  async categoryTree() {
    const all = await this.categoryRepo.find({ order: { sort: 'ASC' } });
    const map = new Map<number, any>();
    all.forEach((c) =>
      map.set(Number(c.id), {
        id: Number(c.id),
        parentId: Number(c.parentId),
        name: c.name,
        code: c.code,
        sort: c.sort,
        children: [],
      }),
    );
    const roots: any[] = [];
    map.forEach((node) => {
      if (!node.parentId || !map.has(node.parentId)) roots.push(node);
      else map.get(node.parentId).children.push(node);
    });
    return roots;
  }

  async createCategory(data: Partial<SrmMaterialCategory>) {
    return this.categoryRepo.save(
      this.categoryRepo.create({ ...data, parentId: data.parentId ?? 0, status: data.status ?? 1 }),
    );
  }

  async updateCategory(id: number, data: Partial<SrmMaterialCategory>) {
    const cat = await this.categoryRepo.findOne({ where: { id } });
    if (!cat) throw new NotFoundException('分类不存在');
    return this.categoryRepo.save({ ...cat, ...data });
  }

  async removeCategory(id: number) {
    const children = await this.categoryRepo.count({ where: { parentId: id } });
    if (children > 0) throw new BusinessException('存在子分类，无法删除');
    await this.categoryRepo.softDelete(id);
  }

  // ---------------- 价目表 ----------------

  async pricePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    materialId?: number;
    supplierId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.priceRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect(SrmMaterial, 'm', 'm.id = p.materialId')
      .leftJoinAndSelect(SrmSupplier, 's', 's.id = p.supplierId');
    if (query.keyword) {
      qb.andWhere('(m.name LIKE :kw OR m.code LIKE :kw OR s.name LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.materialId) qb.andWhere('p.materialId = :mid', { mid: query.materialId });
    if (query.supplierId) qb.andWhere('p.supplierId = :sid', { sid: query.supplierId });
    // 数据权限：价目表跟随供应商的负责采购员（价目表自身无 buyer_id）
    if (user && !user.isAdmin) {
      qb.andWhere('s.buyerId = :__scope_user', { __scope_user: user.userId });
    }
    const [list, total] = await qb
      .orderBy('p.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list: list.map((p) => ({ ...p, priceStatus: calcPriceStatus(p) })), total, page, pageSize };
  }

  async createPrice(data: Partial<SrmPriceBook>) {
    if (!data.materialId || !data.supplierId) {
      throw new BusinessException('请选择物料与供应商');
    }
    if (data.startDate && data.endDate && new Date(data.startDate) > new Date(data.endDate)) {
      throw new BusinessException('生效日期不能晚于失效日期');
    }
    return this.priceRepo.save(
      this.priceRepo.create({
        ...data,
        taxRate: data.taxRate ?? 13,
        currency: data.currency ?? 'CNY',
        status: data.status ?? 1,
      }),
    );
  }

  async updatePrice(id: number, data: Partial<SrmPriceBook>) {
    const price = await this.priceRepo.findOne({ where: { id } });
    if (!price) throw new NotFoundException('价目记录不存在');
    if (data.startDate && data.endDate && new Date(data.startDate) > new Date(data.endDate)) {
      throw new BusinessException('生效日期不能晚于失效日期');
    }
    await this.priceRepo.save({ ...price, ...data });
    return this.priceRepo.findOne({ where: { id } });
  }

  async removePrice(id: number) {
    await this.priceRepo.softDelete(id);
  }

  // ---------------- Excel ----------------

  async exportExcel(query: { keyword?: string; categoryId?: number; ids?: number[] }) {
    const qb = this.repo
      .createQueryBuilder('m')
      .leftJoinAndSelect(SrmMaterialCategory, 'c', 'c.id = m.categoryId');
    if (query.keyword) {
      qb.andWhere('(m.name LIKE :kw OR m.code LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.categoryId) qb.andWhere('m.categoryId = :cid', { cid: query.categoryId });
    // 按勾选的 id 批量导出
    if (query.ids?.length) {
      qb.andWhere('m.id IN (:...ids)', { ids: query.ids });
    }
    const list = await qb.orderBy('m.id', 'ASC').getMany();

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('物料档案');
    sheet.columns = [
      { header: '物料编码', key: 'code', width: 16 },
      { header: '物料名称', key: 'name', width: 24 },
      { header: '分类', key: 'category', width: 14 },
      { header: '规格型号', key: 'spec', width: 26 },
      { header: '单位', key: 'unit', width: 8 },
      { header: '物料类型', key: 'materialType', width: 12 },
      { header: '关键件', key: 'isKey', width: 10 },
      { header: '默认税率(%)', key: 'taxRate', width: 14 },
      { header: '需要检验', key: 'inspectRequired', width: 10 },
      { header: '安全库存', key: 'safetyStock', width: 12 },
    ];
    const typeMap: Record<string, string> = {
      RAW: '原材料',
      FINISHED: '成品',
      PACKAGING: '包装材料',
      CONSUMABLE: '耗材',
    };
    list.forEach((m: any) => {
      sheet.addRow({
        code: m.code,
        name: m.name,
        category: m.category?.name ?? '',
        spec: m.spec,
        unit: m.unit,
        materialType: typeMap[m.materialType] ?? m.materialType,
        isKey: m.isKey === 1 ? '是' : '否',
        taxRate: m.taxRate,
        inspectRequired: m.inspectRequired === 1 ? '是' : '否',
        safetyStock: m.safetyStock,
      });
    });
    sheet.getRow(1).font = { bold: true };
    return workbook.xlsx.writeBuffer();
  }

  /** Excel 批量导入物料，逐行反馈失败原因 */
  async importExcel(buffer: Buffer) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new BusinessException('Excel 中没有可读取的工作表');

    const headerMap: Record<string, number> = {};
    sheet.getRow(1).eachCell((cell, col) => {
      headerMap[String(cell.value ?? '').trim()] = col;
    });

    const typeMap: Record<string, string> = {
      原材料: 'RAW',
      成品: 'FINISHED',
      包装材料: 'PACKAGING',
      耗材: 'CONSUMABLE',
      RAW: 'RAW',
      FINISHED: 'FINISHED',
      PACKAGING: 'PACKAGING',
      CONSUMABLE: 'CONSUMABLE',
    };

    const results: Array<{ row: number; success: boolean; message: string }> = [];
    let successCount = 0;

    for (let i = 2; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);
      const name = str(row, headerMap['物料名称']);
      if (!name && !str(row, headerMap['物料编码'])) continue;
      try {
        const code = str(row, headerMap['物料编码']) || (await this.nextCode());
        if (!name) throw new BusinessException('物料名称不能为空');
        const exists = await this.repo.findOne({ where: { code } });
        const payload: Partial<SrmMaterial> = {
          code,
          name,
          spec: str(row, headerMap['规格型号']) || null,
          unit: str(row, headerMap['单位']) || '个',
          materialType: typeMap[str(row, headerMap['物料类型'])] ?? 'RAW',
          isKey: str(row, headerMap['关键件']) === '是' ? 1 : 0,
          taxRate: Number(str(row, headerMap['默认税率(%)'])) || 13,
          inspectRequired: str(row, headerMap['需要检验']) === '是' ? 1 : 0,
          safetyStock: Number(str(row, headerMap['安全库存'])) || 0,
        };
        if (exists) {
          await this.repo.update(exists.id, payload);
        } else {
          await this.repo.save(this.repo.create(payload));
        }
        successCount++;
        results.push({ row: i, success: true, message: exists ? '已更新' : '导入成功' });
      } catch (e) {
        results.push({
          row: i,
          success: false,
          message: e instanceof Error ? e.message : '导入失败',
        });
      }
    }
    return { total: results.length, successCount, failCount: results.length - successCount, results };
  }

  private async nextCode(): Promise<string> {
    const rows: Array<{ maxCode: string | null }> = await this.repo
      .createQueryBuilder('m')
      .select('MAX(m.code)', 'maxCode')
      .where('m.code LIKE :kw', { kw: 'MAT%' })
      .getRawMany();
    const max = rows?.[0]?.maxCode;
    const seq = max ? Number(String(max).slice(3)) + 1 : 1;
    return `MAT${String(seq).padStart(7, '0')}`;
  }
}

/** 价目生效状态：未生效 / 生效中 / 即将到期 / 已到期 */
export function calcPriceStatus(price: {
  startDate: Date;
  endDate: Date;
  status: number;
}): string {
  if (price.status !== 1) return 'NOT_EFFECTIVE';
  const today = new Date();
  const start = new Date(price.startDate);
  const end = new Date(price.endDate);
  if (start > today) return 'NOT_EFFECTIVE';
  if (end < today) return 'EXPIRED';
  const soon = new Date(today.getTime() + 30 * 24 * 3600 * 1000);
  if (end <= soon) return 'EXPIRING';
  return 'EFFECTIVE';
}

function str(row: ExcelJS.Row, col?: number): string {
  if (!col) return '';
  const v = row.getCell(col).value;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like, In } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmSupplierQualification } from './entities/srm-supplier-qualification.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { DataScopeService } from '../../common/data-scope';

@Injectable()
export class SupplierService {
  constructor(
    @InjectRepository(SrmSupplier) private readonly repo: Repository<SrmSupplier>,
    @InjectRepository(SrmSupplierQualification)
    private readonly qualRepo: Repository<SrmSupplierQualification>,
    private readonly dataScope: DataScopeService,
  ) {}

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    level?: string;
    status?: string;
    buyerId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('s');
    if (query.keyword) {
      qb.andWhere(
        '(s.name LIKE :kw OR s.code LIKE :kw OR s.shortName LIKE :kw OR s.contact LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.level) qb.andWhere('s.level = :level', { level: query.level });
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    if (query.buyerId) qb.andWhere('s.buyerId = :buyerId', { buyerId: query.buyerId });
    if (user) {
      this.dataScope.apply(qb, 's', user, ['buyer_id']);
    }

    const [list, total] = await qb
      .orderBy('s.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { list, total, page, pageSize };
  }

  /** 可选为邀请对象的合格供应商 */
  async listQualified() {
    return this.repo.find({
      where: { status: 'QUALIFIED' },
      order: { level: 'ASC', name: 'ASC' },
    });
  }

  async detail(id: number, user?: LoginUser) {
    const supplier = await this.repo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('供应商不存在');
    if (user && !this.dataScope.canOperate(user, [supplier.buyerId])) {
      throw new NotFoundException('供应商不存在');
    }
    const qualifications = await this.qualRepo.find({
      where: { supplierId: id },
      order: { id: 'DESC' },
    });
    return { ...supplier, qualifications };
  }

  async create(data: Partial<SrmSupplier>) {
    if (!data.code) {
      data.code = await this.nextCode();
    }
    const exists = await this.repo.findOne({ where: { code: data.code } });
    if (exists) throw new BusinessException(`供应商编码 ${data.code} 已存在`);
    const supplier = await this.repo.save(
      this.repo.create({
        ...data,
        level: data.level ?? 'GENERAL',
        status: data.status ?? 'QUALIFIED',
      }),
    );
    return supplier;
  }

  async update(id: number, data: Partial<SrmSupplier>) {
    const supplier = await this.repo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('供应商不存在');
    if (data.code && data.code !== supplier.code) {
      const exists = await this.repo.findOne({ where: { code: data.code } });
      if (exists) throw new BusinessException(`供应商编码 ${data.code} 已存在`);
    }
    await this.repo.save({ ...supplier, ...data });
    return this.repo.findOne({ where: { id } });
  }

  async remove(id: number) {
    const supplier = await this.repo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('供应商不存在');
    await this.repo.softDelete(id);
  }

  /** 状态变更（合格/暂停/淘汰/黑名单） */
  async changeStatus(id: number, status: string) {
    const allowed = ['QUALIFIED', 'SUSPENDED', 'ELIMINATED', 'BLACKLIST'];
    if (!allowed.includes(status)) throw new BusinessException('非法的供应商状态');
    const supplier = await this.repo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('供应商不存在');
    await this.repo.update(id, { status });
    return this.repo.findOne({ where: { id } });
  }

  // ---------------- 资质附件 ----------------

  async addQualification(id: number, data: Partial<SrmSupplierQualification>) {
    const supplier = await this.repo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('供应商不存在');
    return this.qualRepo.save(this.qualRepo.create({ ...data, supplierId: id }));
  }

  async removeQualification(id: number) {
    await this.qualRepo.softDelete(id);
  }

  // ---------------- Excel ----------------

  async exportExcel(
    query: { keyword?: string; level?: string; status?: string; ids?: number[] },
    user?: LoginUser,
  ) {
    const qb = this.repo.createQueryBuilder('s');
    if (query.keyword) {
      qb.andWhere('(s.name LIKE :kw OR s.code LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.level) qb.andWhere('s.level = :level', { level: query.level });
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    // 按勾选的 id 批量导出
    if (query.ids?.length) {
      qb.andWhere('s.id IN (:...ids)', { ids: query.ids });
    }
    // 导出同样受数据权限约束
    if (user) {
      this.dataScope.apply(qb, 's', user, ['buyer_id']);
    }
    const list = await qb.orderBy('s.id', 'ASC').getMany();

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('供应商档案');
    sheet.columns = [
      { header: '供应商编码', key: 'code', width: 14 },
      { header: '供应商名称', key: 'name', width: 32 },
      { header: '简称', key: 'shortName', width: 14 },
      { header: '等级', key: 'level', width: 10 },
      { header: '状态', key: 'status', width: 10 },
      { header: '联系人', key: 'contact', width: 12 },
      { header: '联系电话', key: 'phone', width: 16 },
      { header: '邮箱', key: 'email', width: 24 },
      { header: '地址', key: 'address', width: 34 },
      { header: '纳税人识别号', key: 'taxNo', width: 22 },
      { header: '开户行', key: 'bankName', width: 24 },
      { header: '银行账号', key: 'bankAccount', width: 22 },
      { header: '标签', key: 'tags', width: 20 },
      { header: '准入日期', key: 'qualifyDate', width: 14 },
      { header: '资质有效期至', key: 'expireDate', width: 14 },
    ];
    const levelMap: Record<string, string> = {
      STRATEGIC: '战略',
      CORE: '核心',
      GENERAL: '一般',
      ALTERNATE: '备选',
    };
    const statusMap: Record<string, string> = {
      QUALIFIED: '合格',
      SUSPENDED: '暂停',
      ELIMINATED: '淘汰',
      BLACKLIST: '黑名单',
    };
    list.forEach((s) => {
      sheet.addRow({
        ...s,
        level: levelMap[s.level] ?? s.level,
        status: statusMap[s.status] ?? s.status,
        qualifyDate: s.qualifyDate ? fmtDate(s.qualifyDate) : '',
        expireDate: s.expireDate ? fmtDate(s.expireDate) : '',
      });
    });
    sheet.getRow(1).font = { bold: true };
    return workbook.xlsx.writeBuffer();
  }

  /**
   * Excel 批量导入：逐行处理，返回成功数与每行失败原因。
   */
  async importExcel(buffer: Buffer) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new BusinessException('Excel 中没有可读取的工作表');

    const levelMap: Record<string, string> = {
      战略: 'STRATEGIC',
      核心: 'CORE',
      一般: 'GENERAL',
      备选: 'ALTERNATE',
      STRATEGIC: 'STRATEGIC',
      CORE: 'CORE',
      GENERAL: 'GENERAL',
      ALTERNATE: 'ALTERNATE',
    };
    const statusMap: Record<string, string> = {
      合格: 'QUALIFIED',
      暂停: 'SUSPENDED',
      淘汰: 'ELIMINATED',
      黑名单: 'BLACKLIST',
      QUALIFIED: 'QUALIFIED',
      SUSPENDED: 'SUSPENDED',
      ELIMINATED: 'ELIMINATED',
      BLACKLIST: 'BLACKLIST',
    };

    const headerMap: Record<string, number> = {};
    sheet.getRow(1).eachCell((cell, col) => {
      const key = String(cell.value ?? '').trim();
      headerMap[key] = col;
    });

    const results: Array<{ row: number; success: boolean; message: string }> = [];
    let successCount = 0;

    for (let i = 2; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);
      const name = str(row, headerMap['供应商名称']);
      if (!name && !str(row, headerMap['供应商编码'])) {
        continue;
      }
      try {
        const code = str(row, headerMap['供应商编码']) || (await this.nextCode());
        const exists = await this.repo.findOne({ where: { code } });
        const payload: Partial<SrmSupplier> = {
          code,
          name,
          shortName: str(row, headerMap['简称']) || null,
          level: levelMap[str(row, headerMap['等级'])] ?? 'GENERAL',
          status: statusMap[str(row, headerMap['状态'])] ?? 'QUALIFIED',
          contact: str(row, headerMap['联系人']) || null,
          phone: str(row, headerMap['联系电话']) || null,
          email: str(row, headerMap['邮箱']) || null,
          address: str(row, headerMap['地址']) || null,
          taxNo: str(row, headerMap['纳税人识别号']) || null,
          bankName: str(row, headerMap['开户行']) || null,
          bankAccount: str(row, headerMap['银行账号']) || null,
          tags: str(row, headerMap['标签']) || null,
        };
        if (!payload.name) throw new BusinessException('供应商名称不能为空');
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
      .createQueryBuilder('s')
      .select('MAX(s.code)', 'maxCode')
      .where('s.code LIKE :kw', { kw: 'SUP%' })
      .getRawMany();
    const max = rows?.[0]?.maxCode;
    const seq = max ? Number(String(max).slice(3)) + 1 : 1;
    return `SUP${String(seq).padStart(4, '0')}`;
  }
}

function str(row: ExcelJS.Row, col?: number): string {
  if (!col) return '';
  const v = row.getCell(col).value;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return fmtDate(v);
  return String(v).trim();
}

function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

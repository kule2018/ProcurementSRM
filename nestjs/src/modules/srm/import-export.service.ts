import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { randomBytes } from 'crypto';
import { SrmImportTemplate } from './entities/srm-import-template.entity';
import { SrmImportError } from './entities/srm-import-error.entity';

/**
 * 导入导出服务（D7）。
 *
 * 解决三个线上常见痛点：
 * 1. **导入模板不匹配实际字段** —— 模板由后台配置，
 *    字段映射（Excel 列 → 系统字段）可在线调整，不用改代码发版；
 * 2. **导入出错只提示「导入失败」** —— 逐行逐字段记录错误，
 *    用户可下载「错误行 Excel」，里面标注了哪一行哪个字段错了；
 * 3. **重复导入产生脏数据** —— 支持按唯一键判重，重复行直接报错跳过。
 *
 * 流程：
 * ```
 * 下载模板 → 填写 → 上传（校验）→ 返回批次号 + 错误清单
 *          → 修正后重新上传 → 确认导入（入库）
 * ```
 */
export interface ImportField {
  /** Excel 表头名 */
  header: string;
  /** 系统字段名 */
  field: string;
  /** 是否必填 */
  required?: boolean;
  /** 数据类型 */
  type?: 'string' | 'number' | 'date' | 'enum';
  /** 枚举可选值 */
  options?: string[];
  /** 字段说明（写在模板第二行） */
  remark?: string;
}

export interface ImportSpec {
  bizType: string;
  templateName: string;
  fields: ImportField[];
  /** 唯一键字段（用于判重），如 ['code'] */
  uniqueKeys?: string[];
  remark?: string;
}

@Injectable()
export class ImportExportService {
  private readonly logger = new Logger('ImportExport');

  constructor(
    @InjectRepository(SrmImportTemplate)
    private readonly templateRepo: Repository<SrmImportTemplate>,
    @InjectRepository(SrmImportError)
    private readonly errorRepo: Repository<SrmImportError>,
  ) {}

  // ---------------------------------------------------------------
  // 模板
  // ---------------------------------------------------------------

  /**
   * 生成导入模板 Excel。
   * 第一行是表头，第二行是填写说明（灰色），第三行开始是示例数据。
   */
  async buildTemplate(spec: ImportSpec): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SRM 采购协同系统';
    const sheet = workbook.addWorksheet('导入模板');

    sheet.columns = spec.fields.map((f) => ({
      header: f.header,
      key: f.field,
      width: Math.max(14, f.header.length * 2 + 4),
    }));

    // 说明行
    const tipRow = sheet.addRow(
      spec.fields.map((f) =>
        f.required
          ? `必填${f.remark ? `｜${f.remark}` : ''}`
          : `选填${f.remark ? `｜${f.remark}` : ''}`,
      ),
    );
    tipRow.font = { size: 10, color: { argb: 'FF6B7280' } };
    tipRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF3F4F6' },
    };

    // 示例行
    sheet.addRow(
      spec.fields.map((f) => {
        if (f.options?.length) return f.options[0];
        switch (f.type) {
          case 'number':
            return 1;
          case 'date':
            return '2026-01-01';
          default:
            return f.header;
        }
      }),
    );

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2563EB' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 22;
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    if (spec.remark) {
      sheet.headerFooter.oddHeader = `&L${spec.remark}`;
    }

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  /** 模板配置管理 */
  async listTemplates(bizType?: string) {
    const qb = this.templateRepo.createQueryBuilder('t');
    if (bizType) qb.andWhere('t.bizType = :bizType', { bizType });
    return qb.orderBy('t.id', 'ASC').getMany();
  }

  async saveTemplate(data: any) {
    if (data.id) {
      const row = await this.templateRepo.findOne({ where: { id: data.id } });
      if (!row) throw new Error('模板不存在');
      await this.templateRepo.save({ ...row, ...data });
    } else {
      await this.templateRepo.save(this.templateRepo.create(data));
    }
    return this.listTemplates();
  }

  async removeTemplate(id: number) {
    await this.templateRepo.softDelete(id);
  }

  // ---------------------------------------------------------------
  // 校验
  // ---------------------------------------------------------------

  /**
   * 校验上传的 Excel，返回批次号与解析结果。
   *
   * @param spec    导入规格
   * @param buffer  Excel 文件内容
   * @param uniqueCheck 唯一键判重回调：async (row) => boolean（已存在返回 true）
   */
  async validate(
    spec: ImportSpec,
    buffer: Buffer,
    uniqueCheck?: (row: Record<string, any>) => Promise<boolean>,
  ): Promise<{
    batchNo: string;
    total: number;
    validCount: number;
    errorCount: number;
    errors: any[];
    rows: Record<string, any>[];
  }> {
    const batchNo = `IMP${Date.now()}${randomBytes(2).toString('hex').toUpperCase()}`;
    const rows = await this.readRows(spec, buffer);

    const errors: any[] = [];
    const validRows: Record<string, any>[] = [];
    const seenUnique = new Map<string, number>();

    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i];
      const rowNo = i + 3; // Excel 行号：1 表头 2 说明 3 起数据
      const row: Record<string, any> = {};
      let rowOk = true;

      for (const field of spec.fields) {
        const rawValue = raw[field.header];
        const value = this.parseValue(rawValue, field);

        if (value === null || value === '') {
          if (field.required) {
            errors.push({
              batchNo,
              bizType: spec.bizType,
              rowNo,
              fieldName: field.header,
              errorMsg: `「${field.header}」为必填项`,
              rawData: JSON.stringify(raw),
            });
            rowOk = false;
          }
          continue;
        }

        if (field.type === 'number' && Number.isNaN(Number(value))) {
          errors.push({
            batchNo,
            bizType: spec.bizType,
            rowNo,
            fieldName: field.header,
            errorMsg: `「${field.header}」应为数字，当前值「${value}」`,
            rawData: JSON.stringify(raw),
          });
          rowOk = false;
          continue;
        }

        if (field.type === 'date' && Number.isNaN(Date.parse(String(value)))) {
          errors.push({
            batchNo,
            bizType: spec.bizType,
            rowNo,
            fieldName: field.header,
            errorMsg: `「${field.header}」日期格式无效（建议 YYYY-MM-DD）`,
            rawData: JSON.stringify(raw),
          });
          rowOk = false;
          continue;
        }

        if (field.type === 'enum' && field.options?.length) {
          if (!field.options.includes(String(value))) {
            errors.push({
              batchNo,
              bizType: spec.bizType,
              rowNo,
              fieldName: field.header,
              errorMsg: `「${field.header}」取值无效，可选：${field.options.join('/')}`,
              rawData: JSON.stringify(raw),
            });
            rowOk = false;
            continue;
          }
        }

        row[field.field] = value;
      }

      // 唯一键：批内重复 + 库内重复
      if (rowOk && spec.uniqueKeys?.length) {
        const key = spec.uniqueKeys
          .map((k) => String(row[k] ?? '').trim())
          .join('|');
        if (seenUnique.has(key)) {
          errors.push({
            batchNo,
            bizType: spec.bizType,
            rowNo,
            fieldName: spec.uniqueKeys.join('/'),
            errorMsg: `与第 ${seenUnique.get(key)} 行重复（${key}）`,
            rawData: JSON.stringify(raw),
          });
          rowOk = false;
        } else {
          seenUnique.set(key, rowNo);
          if (uniqueCheck && (await uniqueCheck(row))) {
            errors.push({
              batchNo,
              bizType: spec.bizType,
              rowNo,
              fieldName: spec.uniqueKeys.join('/'),
              errorMsg: `系统中已存在相同数据（${key}）`,
              rawData: JSON.stringify(raw),
            });
            rowOk = false;
          }
        }
      }

      if (rowOk) validRows.push(row);
    }

    // 落库错误清单，供后续下载
    if (errors.length) {
      try {
        const entities = errors.map((e) =>
          this.errorRepo.create({
            batchNo: e.batchNo,
            bizType: e.bizType,
            rowNo: e.rowNo,
            fieldName: e.fieldName ?? null,
            errorMsg: e.errorMsg,
            rawData: e.rawData ?? null,
          }),
        );
        await this.errorRepo.save(entities);
      } catch (e) {
        this.logger.warn(`写导入错误日志失败：${(e as Error).message}`);
      }
    }

    return {
      batchNo,
      total: rows.length,
      validCount: validRows.length,
      errorCount: errors.length,
      errors,
      rows: validRows,
    };
  }

  /** 读 Excel（跳过表头与说明行） */
  private async readRows(
    spec: ImportSpec,
    buffer: Buffer,
  ): Promise<Record<string, any>[]> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error('Excel 文件中没有工作表');

    const rows: Record<string, any>[] = [];
    // 第 1 行表头，第 2 行说明，第 3 行起是数据
    for (let i = 3; i <= sheet.rowCount; i += 1) {
      const excelRow = sheet.getRow(i);
      const row: Record<string, any> = {};
      let hasValue = false;
      spec.fields.forEach((field, idx) => {
        const cell = excelRow.getCell(idx + 1);
        const value = cell?.value;
        row[field.header] =
          value && typeof value === 'object' && 'result' in value
            ? value.result
            : value;
        if (row[field.header] !== null && row[field.header] !== undefined && row[field.header] !== '') {
          hasValue = true;
        }
      });
      if (hasValue) rows.push(row);
    }
    return rows;
  }

  /** 单元格值解析 */
  private parseValue(value: any, field: ImportField): any {
    if (value === null || value === undefined) return '';
    let v = value;
    if (typeof v === 'object' && 'result' in v) v = v.result;
    if (typeof v === 'object' && 'richText' in v) {
      v = v.richText.map((t: any) => t.text).join('');
    }
    if (typeof v === 'object' && 'text' in v) v = v.text;
    const text = String(v).trim();
    if (!text) return '';
    if (field.type === 'number') {
      const n = Number(text.replace(/,/g, ''));
      return Number.isNaN(n) ? text : n;
    }
    return text;
  }

  // ---------------------------------------------------------------
  // 错误行下载
  // ---------------------------------------------------------------

  /** 生成错误行 Excel */
  async buildErrorFile(batchNo: string): Promise<Buffer> {
    const errors = await this.errorRepo.find({
      where: { batchNo },
      order: { rowNo: 'ASC' },
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('错误行');
    sheet.columns = [
      { header: '行号', key: 'rowNo', width: 10 },
      { header: '出错字段', key: 'fieldName', width: 22 },
      { header: '错误原因', key: 'errorMsg', width: 50 },
      { header: '原始内容', key: 'rawData', width: 60 },
    ];
    errors.forEach((e) => {
      sheet.addRow({
        rowNo: e.rowNo,
        fieldName: e.fieldName ?? '',
        errorMsg: e.errorMsg,
        rawData: e.rawData ?? '',
      });
    });

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFDC2626' },
    };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  /** 查某批次的错误清单 */
  async listErrors(batchNo: string) {
    return this.errorRepo.find({ where: { batchNo }, order: { rowNo: 'ASC' } });
  }
}

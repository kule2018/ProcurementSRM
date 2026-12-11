import * as ExcelJS from 'exceljs';

export interface ExcelColumn {
  header: string;
  key: string;
  width?: number;
  /** 取值函数，缺省用 row[key] */
  value?: (row: any) => any;
}

/**
 * 通用 Excel 导出工具。
 * 所有业务列表的导出都走这里，保证表头样式一致。
 */
export async function buildExcel(
  sheetName: string,
  columns: ExcelColumn[],
  rows: any[],
  title?: string,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SRM 采购协同系统';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName);

  sheet.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? 16,
  }));

  rows.forEach((row) => {
    const item: Record<string, any> = {};
    columns.forEach((c) => {
      const raw = c.value ? c.value(row) : row?.[c.key];
      item[c.key] = formatCell(raw);
    });
    sheet.addRow(item);
  });

  // 表头加粗 + 冻结首行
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

  // 自动换行
  sheet.eachRow((row, idx) => {
    if (idx > 1) {
      row.alignment = { vertical: 'middle', wrapText: true };
    }
  });

  if (title) {
    sheet.headerFooter.oddHeader = `&L${title}`;
  }
  sheet.headerFooter.oddFooter = '&R第 &P 页 / 共 &N 页';

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/** 单元格值格式化：日期转字符串、null 转空串 */
function formatCell(v: any): string | number {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    const hh = String(v.getHours()).padStart(2, '0');
    const mm = String(v.getMinutes()).padStart(2, '0');
    const ss = String(v.getSeconds()).padStart(2, '0');
    return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
  }
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'boolean') return v ? '是' : '否';
  return v;
}

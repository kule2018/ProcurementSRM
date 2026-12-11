import { buildExcel } from './excel-export';
import * as ExcelJS from 'exceljs';

describe('buildExcel', () => {
  it('生成的文件能被 ExcelJS 重新读出，表头与行数正确', async () => {
    const buffer = await buildExcel(
      '测试表',
      [
        { header: '单号', key: 'no' },
        { header: '金额', key: 'amount' },
        { header: '状态', key: 'status', value: (r) => (r.ok ? '成功' : '失败') },
      ],
      [
        { no: 'PR001', amount: 100.5, ok: true },
        { no: 'PR002', amount: 200, ok: false },
      ],
      '测试台账',
    );

    expect(Buffer.isBuffer(buffer)).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet('测试表')!;

    expect(ws.rowCount).toBe(3); // 表头 + 2 行
    expect(ws.getCell('A1').value).toBe('单号');
    expect(ws.getCell('A2').value).toBe('PR001');
    expect(ws.getCell('B2').value).toBe(100.5);
    expect(ws.getCell('C2').value).toBe('成功');
    expect(ws.getCell('C3').value).toBe('失败');
  });

  it('空数据也能生成只有表头的表', async () => {
    const buffer = await buildExcel('空表', [{ header: 'A', key: 'a' }], []);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet('空表')!;
    expect(ws.rowCount).toBe(1);
  });

  it('null 值转为空串而不是 undefined', async () => {
    const buffer = await buildExcel(
      'T',
      [{ header: '名称', key: 'name' }],
      [{ name: null }],
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet('T')!;
    expect(ws.getCell('A2').value).toBe('');
  });
});

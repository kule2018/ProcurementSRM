import { NoGeneratorService } from './no-generator.service';

describe('NoGeneratorService', () => {
  /** 造一个假的 DataSource，模拟序列表 */
  function fakeDataSource(currentSeq = 0) {
    const state = { seq: currentSeq };
    const query = jest.fn(async (sql: string, params?: any[]) => {
      if (sql.includes('INSERT INTO srm_no_sequence')) {
        state.seq += 1;
        return { affected: 1 };
      }
      if (sql.includes('SELECT current_seq')) {
        return [{ current_seq: state.seq }];
      }
      if (sql.includes('SELECT COUNT(*)')) {
        return [{ c: 0 }];
      }
      return [];
    });
    // 服务走的是 dataSource.transaction(manager => ...)，
    // manager 需要提供 query 能力；这里直接复用同一个 mock。
    const transaction = jest.fn(async (cb: (manager: any) => Promise<any>) =>
      cb({ query }),
    );
    return { dataSource: { query, transaction } as any, state };
  }

  it('生成的单号格式为 前缀 + yyyyMMdd + 4 位流水', async () => {
    const { dataSource } = fakeDataSource();
    const service = new NoGeneratorService(dataSource);
    const no = await service.generate('PR', 'srm_purchase_request', 'request_no');

    expect(no).toMatch(/^PR\d{8}\d{4}$/);
    expect(no.length).toBe(14);
  });

  it('同一天内连续生成，流水号递增', async () => {
    const { dataSource } = fakeDataSource();
    const service = new NoGeneratorService(dataSource);

    const a = await service.generate('PO', 'srm_purchase_order', 'order_no');
    const b = await service.generate('PO', 'srm_purchase_order', 'order_no');

    expect(a).not.toBe(b);
    expect(Number(b.slice(-4))).toBe(Number(a.slice(-4)) + 1);
  });

  it('并发调用不会产生相同单号', async () => {
    const { dataSource } = fakeDataSource();
    const service = new NoGeneratorService(dataSource);

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        service.generate('RFQ', 'srm_inquiry', 'inquiry_no'),
      ),
    );

    expect(new Set(results).size).toBe(10);
  });

  it('序列表不可用时退化为 MAX()+1', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('INSERT INTO srm_no_sequence')) {
        throw new Error('表不存在');
      }
      if (sql.includes('SELECT MAX')) {
        return [{ maxNo: 'PR2026010100007' }];
      }
      if (sql.includes('SELECT COUNT(*)')) {
        return [{ c: 0 }];
      }
      return [];
    });
    const service = new NoGeneratorService({
      query,
      transaction: async () => {
        throw new Error('表不存在');
      },
    } as any);
    const no = await service.generate('PR', 'srm_purchase_request', 'request_no');

    expect(no.endsWith('0008')).toBe(true);
  });

  it('不同前缀互不影响', async () => {
    const { dataSource } = fakeDataSource();
    const service = new NoGeneratorService(dataSource);

    const pr = await service.generate('PR', 'srm_purchase_request', 'request_no');
    const po = await service.generate('PO', 'srm_purchase_order', 'order_no');

    expect(pr.startsWith('PR')).toBe(true);
    expect(po.startsWith('PO')).toBe(true);
  });
});

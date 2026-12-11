import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmCurrency } from './entities/srm-currency.entity';
import { SrmExchangeRate } from './entities/srm-exchange-rate.entity';

/**
 * 多币种服务（D9）。
 *
 * 跨境采购不可避免要处理多币种。这里提供：
 * 1. 币种字典管理（CNY / USD / EUR …）；
 * 2. 汇率维护与查询（取指定日期或最近可用日期的汇率）；
 * 3. 金额换算（源币种 → 目标币种，支持经本位币中转）；
 * 4. 格式化（按币种小数位与符号输出）。
 */
@Injectable()
export class CurrencyService {
  private readonly logger = new Logger('Currency');
  /** 默认本位币 */
  private readonly baseCurrency = 'CNY';

  constructor(
    @InjectRepository(SrmCurrency)
    private readonly currencyRepo: Repository<SrmCurrency>,
    @InjectRepository(SrmExchangeRate)
    private readonly rateRepo: Repository<SrmExchangeRate>,
  ) {}

  // ---------------------------------------------------------------
  // 币种
  // ---------------------------------------------------------------

  async listCurrencies(onlyEnabled = true) {
    const qb = this.currencyRepo.createQueryBuilder('c');
    if (onlyEnabled) qb.andWhere('c.status = 1');
    return qb.orderBy('c.isBase', 'DESC').addOrderBy('c.code', 'ASC').getMany();
  }

  async saveCurrency(data: any) {
    if (data.id) {
      const row = await this.currencyRepo.findOne({ where: { id: data.id } });
      if (!row) throw new Error('币种不存在');
      await this.currencyRepo.save({ ...row, ...data });
    } else {
      await this.currencyRepo.save(this.currencyRepo.create(data));
    }
    return this.listCurrencies(false);
  }

  async removeCurrency(id: number) {
    await this.currencyRepo.softDelete(id);
  }

  // ---------------------------------------------------------------
  // 汇率
  // ---------------------------------------------------------------

  async listRates(query: { from?: string; to?: string; limit?: number }) {
    const limit = Math.min(Number(query.limit ?? 100), 500);
    const qb = this.rateRepo.createQueryBuilder('r');
    if (query.from) qb.andWhere('r.fromCurrency = :from', { from: query.from });
    if (query.to) qb.andWhere('r.toCurrency = :to', { to: query.to });
    return qb.orderBy('r.rateDate', 'DESC').take(limit).getMany();
  }

  /** 维护汇率（同一天同币对覆盖） */
  async saveRate(data: {
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    rateDate?: string;
    source?: string;
  }) {
    const rateDate = data.rateDate ?? new Date().toISOString().slice(0, 10);
    const existing = await this.rateRepo.findOne({
      where: {
        fromCurrency: data.fromCurrency,
        toCurrency: data.toCurrency,
        rateDate: new Date(rateDate),
      },
    });
    if (existing) {
      await this.rateRepo.update(existing.id, {
        rate: data.rate,
        source: data.source ?? existing.source,
      });
      return existing.id;
    }
    const row = await this.rateRepo.save(
      this.rateRepo.create({
        fromCurrency: data.fromCurrency,
        toCurrency: data.toCurrency,
        rate: data.rate,
        rateDate: new Date(rateDate),
        source: data.source ?? 'MANUAL',
      }),
    );
    return row.id;
  }

  /**
   * 取汇率：优先精确日期，否则取该币对最近一条。
   */
  async getRate(from: string, to: string, date?: string): Promise<number | null> {
    if (from === to) return 1;
    const qb = this.rateRepo
      .createQueryBuilder('r')
      .where('r.fromCurrency = :from', { from })
      .andWhere('r.toCurrency = :to', { to });
    if (date) {
      qb.andWhere('r.rateDate = :date', { date });
    }
    const row = await qb.orderBy('r.rateDate', 'DESC').getOne();
    if (row) return Number(row.rate);

    // 尝试反向汇率
    const rev = await this.rateRepo
      .createQueryBuilder('r')
      .where('r.fromCurrency = :to', { to })
      .andWhere('r.toCurrency = :from', { from })
      .orderBy('r.rateDate', 'DESC')
      .getOne();
    if (rev && Number(rev.rate) !== 0) return 1 / Number(rev.rate);
    return null;
  }

  /**
   * 金额换算。
   *
   * 直接汇率找不到时，尝试经本位币中转：
   * CNY → USD：CNY→CNY=1，再乘 USD→CNY 的倒数。
   */
  async convert(
    amount: number,
    from: string,
    to: string,
    date?: string,
  ): Promise<{ amount: number; rate: number; via?: string } | null> {
    if (from === to) return { amount, rate: 1 };
    const rate = await this.getRate(from, to, date);
    if (rate) {
      return { amount: this.round(amount * rate, 2), rate };
    }
    // 中转
    const base = this.baseCurrency;
    if (from !== base && to !== base) {
      const r1 = await this.getRate(from, base, date);
      const r2 = await this.getRate(base, to, date);
      if (r1 && r2) {
        const combined = r1 * r2;
        return {
          amount: this.round(amount * combined, 2),
          rate: combined,
          via: base,
        };
      }
    }
    return null;
  }

  /** 格式化金额 */
  async format(amount: number, currency = this.baseCurrency): Promise<string> {
    const info = await this.currencyRepo.findOne({ where: { code: currency } });
    const symbol = info?.symbol ?? currency;
    const decimals = info?.decimals ?? 2;
    const value = Number(amount ?? 0).toFixed(decimals);
    const [intPart, decPart] = value.split('.');
    const withSeparator = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${symbol}${withSeparator}${decPart ? `.${decPart}` : ''}`;
  }

  /** 系统默认币种 */
  get base(): string {
    return this.baseCurrency;
  }

  private round(v: number, digits: number): number {
    const factor = Math.pow(10, digits);
    return Math.round(v * factor) / factor;
  }
}

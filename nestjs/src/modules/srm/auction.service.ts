import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmAuction } from './entities/srm-auction.entity';
import { SrmAuctionBid } from './entities/srm-auction-bid.entity';
import { SrmQuoteRound } from './entities/srm-quote-round.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmQuote } from './entities/srm-quote.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { NotificationService } from '../system/notification.service';

/**
 * 招标竞价与多轮报价服务（B7）。
 *
 * 支持两种玩法：
 * 1. **多轮报价（暗标压价）**：同一询价开多轮，每轮供应商重新报价，
 *    上一轮的报价保留用于对比，最终按最后一轮定标。
 * 2. **竞价（明价实时）**：英式升价 / 荷兰式降价，供应商实时出价，
 *    结束价最高（英式）或最低（荷兰式）者中标。
 */
@Injectable()
export class AuctionService {
  constructor(
    @InjectRepository(SrmAuction) private readonly auctionRepo: Repository<SrmAuction>,
    @InjectRepository(SrmAuctionBid) private readonly bidRepo: Repository<SrmAuctionBid>,
    @InjectRepository(SrmQuoteRound) private readonly roundRepo: Repository<SrmQuoteRound>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmQuote) private readonly quoteRepo: Repository<SrmQuote>,
    @InjectRepository(SrmQuoteItem) private readonly quoteItemRepo: Repository<SrmQuoteItem>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 一、多轮报价
  // ---------------------------------------------------------------

  /** 询价的轮次列表 */
  async roundList(inquiryId: number) {
    return this.roundRepo.find({
      where: { inquiryId },
      order: { roundNo: 'ASC' },
    });
  }

  /** 开启下一轮报价 */
  async openNextRound(inquiryId: number, data: any, user: LoginUser) {
    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new BusinessException('询价单不存在');
    if (!['DRAFT', 'QUOTING', 'CLOSED'].includes(inquiry.status)) {
      throw new BusinessException('当前状态的询价单不能开启新一轮报价');
    }

    const rounds = await this.roundRepo.find({
      where: { inquiryId },
      order: { roundNo: 'DESC' },
    });
    const lastRound = rounds[0];
    const nextRoundNo = (lastRound?.roundNo ?? 0) + 1;

    // 上一轮若还在报价中，要求先截止
    if (lastRound && lastRound.status === 'QUOTING') {
      throw new BusinessException(
        `第 ${lastRound.roundNo} 轮还在报价中，请先截止后再开启下一轮`,
      );
    }

    const round = await this.roundRepo.save(
      this.roundRepo.create({
        inquiryId,
        inquiryNo: inquiry.inquiryNo,
        roundNo: nextRoundNo,
        roundName: data?.roundName ?? `第${nextRoundNo}轮报价`,
        minQuotes: Number(data?.minQuotes ?? 2),
        deadline: data?.deadline ?? null,
        status: 'QUOTING',
        startTime: new Date(),
        remark: data?.remark ?? null,
      }),
    );

    // 更新询价单当前轮次
    await this.inquiryRepo.update(inquiryId, { currentRound: nextRoundNo });

    // 通知受邀供应商
    const invites = await this.dataSource.query(
      'SELECT supplier_id, supplier_name FROM srm_inquiry_invite WHERE inquiry_id = ? AND deleted IS NULL',
      [inquiryId],
    );
    for (const inv of invites) {
      const supplier = await this.supplierRepo.findOne({
        where: { id: inv.supplier_id },
      });
      if (supplier?.email) {
        await this.notification.sendEmail({
          to: [supplier.email],
          subject: `【SRM】询价 ${inquiry.inquiryNo} 第${nextRoundNo}轮报价邀请`,
          content: `询价单「${inquiry.title}」已开启第${nextRoundNo}轮报价，请于 ${
            data?.deadline ?? '截止时间前'
          } 前提交报价。`,
        });
      }
    }

    return round;
  }

  /** 截止某轮报价 */
  async closeRound(roundId: number) {
    const round = await this.roundRepo.findOne({ where: { id: roundId } });
    if (!round) throw new NotFoundException('报价轮次不存在');
    if (round.status !== 'QUOTING') {
      throw new BusinessException('只有报价中的轮次可以截止');
    }

    // 校验有效报价家数
    const quotes = await this.quoteRepo.find({
      where: { inquiryId: round.inquiryId },
    });
    const validCount = quotes.length;
    if (validCount < round.minQuotes) {
      throw new BusinessException(
        `本轮有效报价 ${validCount} 家，少于要求的 ${round.minQuotes} 家，无法截止`,
      );
    }

    await this.roundRepo.update(
      { id: roundId, status: 'QUOTING' },
      { status: 'CLOSED', closeTime: new Date() },
    );
    return this.roundRepo.findOne({ where: { id: roundId } });
  }

  /**
   * 各轮报价对比：同一物料在每轮的价格变化。
   */
  async roundComparison(inquiryId: number) {
    const rounds = await this.roundRepo.find({
      where: { inquiryId },
      order: { roundNo: 'ASC' },
    });
    const quotes = await this.quoteRepo.find({ where: { inquiryId } });
    const quoteIds = quotes.map((q) => q.id);
    const items = quoteIds.length
      ? await this.quoteItemRepo.find({ where: { quoteId: quoteIds as any } })
      : [];

    // 按物料聚合每家每轮的价格（报价表本身没有轮次字段，
    // 这里以报价的创建时间落在哪一轮来归属）
    const result = rounds.map((round) => {
      const roundQuotes = quotes.filter((q) => {
        const t = new Date(q.createTime ?? q.updateTime ?? Date.now()).getTime();
        const start = round.startTime ? new Date(round.startTime).getTime() : 0;
        const end = round.closeTime ? new Date(round.closeTime).getTime() : Infinity;
        return t >= start && t <= end;
      });
      const roundItems = items.filter((i) =>
        roundQuotes.some((q) => q.id === i.quoteId),
      );

      const byMaterial = new Map<
        number,
        { materialId: number; materialCode: string; materialName: string; prices: number[]; total: number }
      >();
      for (const it of roundItems) {
        if (!byMaterial.has(it.materialId)) {
          byMaterial.set(it.materialId, {
            materialId: it.materialId,
            materialCode: it.materialCode,
            materialName: it.materialName,
            prices: [],
            total: 0,
          });
        }
        const bucket = byMaterial.get(it.materialId)!;
        bucket.prices.push(Number(it.price ?? 0));
        bucket.total += Number(it.lineAmount ?? 0);
      }

      return {
        roundNo: round.roundNo,
        roundName: round.roundName,
        status: round.status,
        quoteCount: roundQuotes.length,
        totalAmount: Math.round(
          roundItems.reduce((s, i) => s + Number(i.lineAmount ?? 0), 0) * 100,
        ) / 100,
        materials: Array.from(byMaterial.values()).map((m) => ({
          ...m,
          avgPrice:
            m.prices.length > 0
              ? Math.round((m.prices.reduce((s, p) => s + p, 0) / m.prices.length) * 10000) /
                10000
              : 0,
          minPrice: m.prices.length ? Math.min(...m.prices) : 0,
        })),
      };
    });

    return result;
  }

  // ---------------------------------------------------------------
  // 二、竞价活动
  // ---------------------------------------------------------------

  async auctionPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    inquiryId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.auctionRepo.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere('(a.auctionNo LIKE :kw OR a.inquiryNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.inquiryId) {
      qb.andWhere('a.inquiryId = :inquiryId', { inquiryId: query.inquiryId });
    }
    const [list, total] = await qb
      .orderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async auctionDetail(id: number) {
    const auction = await this.auctionRepo.findOne({ where: { id } });
    if (!auction) throw new NotFoundException('竞价活动不存在');
    const bids = await this.bidRepo.find({
      where: { auctionId: id },
      order: { price: 'DESC', id: 'ASC' },
    });
    return { ...auction, bids };
  }

  /** 创建竞价活动 */
  async createAuction(data: any) {
    const inquiry = await this.inquiryRepo.findOne({ where: { id: data.inquiryId } });
    if (!inquiry) throw new BusinessException('询价单不存在');

    const auctionNo = await this.noGen.generate(
      NO_PREFIX.AUCTION,
      'srm_auction',
      'auction_no',
    );
    return this.auctionRepo.save(
      this.auctionRepo.create({
        auctionNo,
        inquiryId: inquiry.id,
        inquiryNo: inquiry.inquiryNo,
        roundId: data.roundId ?? null,
        auctionType: data.auctionType ?? 'ENGLISH',
        startPrice: data.startPrice ?? null,
        reservePrice: data.reservePrice ?? null,
        minIncrement: data.minIncrement ?? 0,
        currency: data.currency ?? 'CNY',
        startTime: data.startTime ?? null,
        endTime: data.endTime ?? null,
        status: 'DRAFT',
        currentPrice: data.startPrice ?? null,
        remark: data.remark ?? null,
      }),
    );
  }

  /** 开始竞价 */
  async startAuction(id: number) {
    const auction = await this.auctionRepo.findOne({ where: { id } });
    if (!auction) throw new NotFoundException('竞价活动不存在');
    if (auction.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的竞价可以开始');
    }
    if (!auction.startTime || !auction.endTime) {
      throw new BusinessException('请先设置竞价开始与结束时间');
    }
    await this.auctionRepo.update(
      { id, status: 'DRAFT' },
      { status: 'RUNNING', startTime: new Date() },
    );
    return this.auctionDetail(id);
  }

  /**
   * 出价。
   *
   * 英式升价：出价必须高于当前价 + 最小加价幅度；
   * 荷兰式降价：出价必须低于当前价 - 最小加价幅度。
   */
  async bid(id: number, data: { price: number; quantity?: number; supplierId: number }, user: LoginUser) {
    const auction = await this.auctionRepo.findOne({ where: { id } });
    if (!auction) throw new NotFoundException('竞价活动不存在');
    if (auction.status !== 'RUNNING') {
      throw new BusinessException('竞价活动未在进行中');
    }
    if (auction.endTime && new Date(auction.endTime).getTime() < Date.now()) {
      throw new BusinessException('竞价已结束');
    }

    const price = Number(data.price ?? 0);
    if (price <= 0) throw new BusinessException('出价金额必须大于 0');

    const increment = Number(auction.minIncrement ?? 0);
    const current = auction.currentPrice
      ? Number(auction.currentPrice)
      : Number(auction.startPrice ?? 0);

    if (auction.auctionType === 'ENGLISH') {
      const minBid = current + increment;
      if (price < minBid) {
        throw new BusinessException(
          `出价不能低于 ¥${minBid.toFixed(2)}（当前价 ¥${current.toFixed(2)} + 最小加价 ¥${increment.toFixed(2)}）`,
        );
      }
    } else if (auction.auctionType === 'DUTCH') {
      const maxBid = current - increment;
      if (price > maxBid) {
        throw new BusinessException(
          `出价不能高于 ¥${maxBid.toFixed(2)}（当前价 ¥${current.toFixed(2)} - 最小减价 ¥${increment.toFixed(2)}）`,
        );
      }
    }

    // 保留价：低于此价不成交
    if (auction.reservePrice && price < Number(auction.reservePrice)) {
      throw new BusinessException(
        `出价 ¥${price.toFixed(2)} 低于保留价 ¥${Number(auction.reservePrice).toFixed(2)}`,
      );
    }

    return this.dataSource.transaction(async (manager) => {
      // 行锁，避免并发出价导致当前价错乱
      const rows = await manager.query(
        'SELECT id, current_price, bid_count FROM srm_auction WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!rows.length) throw new BusinessException('竞价活动不存在');
      const freshCurrent = Number(rows[0].current_price ?? current);

      if (auction.auctionType === 'ENGLISH' && price < freshCurrent + increment) {
        throw new BusinessException(
          `出价不能低于 ¥${(freshCurrent + increment).toFixed(2)}，请刷新后重试`,
        );
      }

      const supplier = await this.supplierRepo.findOne({
        where: { id: data.supplierId },
      });
      if (!supplier) throw new BusinessException('供应商不存在');

      await manager.save(
        SrmAuctionBid,
        manager.create(SrmAuctionBid, {
          auctionId: id,
          supplierId: supplier.id,
          supplierName: supplier.name,
          price,
          quantity: data.quantity ?? null,
          bidUserId: user.userId,
          bidUserName: user.nickname,
          bidTime: new Date(),
        }),
      );

      await manager.update(SrmAuction, id, {
        currentPrice: price,
        bidCount: Number(rows[0].bid_count ?? 0) + 1,
      });

      return this.auctionDetail(id);
    });
  }

  /** 结束竞价并确定中标人 */
  async finishAuction(id: number) {
    const auction = await this.auctionRepo.findOne({ where: { id } });
    if (!auction) throw new NotFoundException('竞价活动不存在');
    if (auction.status !== 'RUNNING') {
      throw new BusinessException('只有进行中的竞价可以结束');
    }

    const bids = await this.bidRepo.find({
      where: { auctionId: id },
      order: { price: 'DESC', id: 'ASC' },
    });
    if (!bids.length) {
      await this.auctionRepo.update({ id, status: 'RUNNING' }, { status: 'FINISHED' });
      return this.auctionDetail(id);
    }

    // 英式取最高，荷兰式取最低
    const winner =
      auction.auctionType === 'DUTCH' ? bids[bids.length - 1] : bids[0];

    await this.bidRepo.update(
      { auctionId: id, isWinning: 0 },
      { isWinning: 0 },
    );
    await this.bidRepo.update({ id: winner.id }, { isWinning: 1 });
    await this.auctionRepo.update(
      { id, status: 'RUNNING' },
      {
        status: 'FINISHED',
        winnerQuoteId: winner.quoteId,
        winnerSupplierId: winner.supplierId,
        winnerSupplierName: winner.supplierName,
        winnerAmount: Math.round(Number(winner.price) * 100) / 100,
      },
    );

    return this.auctionDetail(id);
  }

  /** 取消竞价 */
  async cancelAuction(id: number, reason?: string) {
    const auction = await this.auctionRepo.findOne({ where: { id } });
    if (!auction) throw new NotFoundException('竞价活动不存在');
    if (auction.status === 'FINISHED') {
      throw new BusinessException('已结束的竞价不能取消');
    }
    await this.auctionRepo.update(
      { id, status: auction.status },
      { status: 'CANCELLED', remark: reason ?? auction.remark },
    );
    return this.auctionDetail(id);
  }
}

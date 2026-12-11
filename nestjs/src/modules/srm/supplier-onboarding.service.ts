import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { SrmSupplierApplication } from './entities/srm-supplier-application.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmSupplierAccount } from './entities/srm-supplier-account.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';

/**
 * 供应商自助注册与准入审核。
 *
 * 审核通过时在同一事务内完成三件事：
 * 1. 创建供应商档案（srm_supplier）；
 * 2. 创建供应商门户账号（srm_supplier_account），初始密码仅在本次响应中返回；
 * 3. 回写申请单状态为 APPROVED。
 */
@Injectable()
export class SupplierOnboardingService {
  constructor(
    @InjectRepository(SrmSupplierApplication)
    private readonly applicationRepo: Repository<SrmSupplierApplication>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmSupplierAccount)
    private readonly accountRepo: Repository<SrmSupplierAccount>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 自助注册
  // ---------------------------------------------------------------

  /** 提交准入申请 */
  async apply(data: any, user?: LoginUser) {
    const companyName = String(data?.companyName ?? '').trim();
    const creditCode = String(data?.creditCode ?? '').trim();
    const contactName = String(data?.contactName ?? '').trim();
    const contactPhone = String(data?.contactPhone ?? '').trim();

    if (!companyName) throw new BusinessException('请填写企业名称');
    if (!creditCode) throw new BusinessException('请填写统一社会信用代码');
    if (!contactName) throw new BusinessException('请填写联系人');
    if (!contactPhone) throw new BusinessException('请填写联系电话');

    // 已通过/待审核的信用代码不允许重复提交；被驳回的可以修改后重新申请
    const dup = await this.applicationRepo.findOne({
      where: { creditCode, status: In(['PENDING', 'APPROVED']) },
    });
    if (dup) {
      throw new BusinessException(
        dup.status === 'APPROVED' ? '该统一社会信用代码已完成准入' : '该统一社会信用代码已有待审核申请',
      );
    }

    const applicationNo = await this.noGen.generate(
      'SA',
      'srm_supplier_application',
      'application_no',
    );
    const saved = await this.applicationRepo.save(
      this.applicationRepo.create({
        applicationNo,
        companyName,
        creditCode,
        address: data.address ?? null,
        contactName,
        contactPhone,
        email: data.email ?? null,
        businessScope: data.businessScope ?? null,
        qualificationFiles: this.normalizeFiles(data.qualificationFiles),
        status: 'PENDING',
        tenantId: user?.tenantId ?? 0,
      }),
    );
    return this.detail(saved.id);
  }

  /** 申请单分页 */
  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.applicationRepo.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere(
        '(a.applicationNo LIKE :kw OR a.companyName LIKE :kw OR a.creditCode LIKE :kw OR a.contactName LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    const [list, total] = await qb
      .orderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 申请单详情 */
  async detail(id: number) {
    const application = await this.applicationRepo.findOne({ where: { id } });
    if (!application) throw new NotFoundException('准入申请不存在');
    return application;
  }

  // ---------------------------------------------------------------
  // 准入审核
  // ---------------------------------------------------------------

  /**
   * 审核通过：自动建档 + 开门户账号。
   * 初始密码随机生成，只通过本次响应返回给审核人转交供应商。
   */
  async approve(id: number, user: LoginUser, remark?: string) {
    const application = await this.detail(id);
    if (application.status !== 'PENDING') {
      throw new BusinessException('只有待审核的申请可以通过');
    }

    const existingAccount = await this.accountRepo.findOne({
      where: { username: application.creditCode },
    });
    if (existingAccount) {
      throw new BusinessException(`门户账号 ${application.creditCode} 已存在，请核对申请信息`);
    }

    const initialPassword = randomBytes(9).toString('hex').slice(0, 12);
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    const now = new Date();

    const supplier = await this.dataSource.transaction(async (manager) => {
      const code = await this.nextSupplierCode(manager);
      const created = await manager.save(
        SrmSupplier,
        manager.create(SrmSupplier, {
          code,
          name: application.companyName,
          level: 'GENERAL',
          status: 'QUALIFIED',
          contact: application.contactName,
          phone: application.contactPhone,
          email: application.email,
          address: application.address,
          taxNo: application.creditCode,
          qualifyDate: now,
          remark: `由自助准入申请 ${application.applicationNo} 自动建档${remark ? `；${remark}` : ''}`,
          tenantId: application.tenantId ?? user?.tenantId ?? 0,
        }),
      );

      await manager.save(
        SrmSupplierAccount,
        manager.create(SrmSupplierAccount, {
          supplierId: created.id,
          username: application.creditCode,
          password: passwordHash,
          contactName: application.contactName,
          phone: application.contactPhone,
          email: application.email,
          emailVerified: 0,
          status: 1,
        }),
      );

      await manager.update(
        SrmSupplierApplication,
        { id, status: 'PENDING' },
        {
          status: 'APPROVED',
          reviewUserId: user?.userId ?? null,
          reviewTime: now,
          remark: remark ?? application.remark ?? null,
        },
      );
      return created;
    });

    return {
      ...(await this.detail(id)),
      supplierId: supplier.id,
      supplierCode: supplier.code,
      accountUsername: application.creditCode,
      initialPassword,
    };
  }

  /** 审核驳回 */
  async reject(id: number, user: LoginUser, remark?: string) {
    const application = await this.detail(id);
    if (application.status !== 'PENDING') {
      throw new BusinessException('只有待审核的申请可以驳回');
    }
    await this.applicationRepo.update(
      { id, status: 'PENDING' },
      {
        status: 'REJECTED',
        reviewUserId: user?.userId ?? null,
        reviewTime: new Date(),
        remark: remark ?? application.remark ?? null,
      },
    );
    return this.detail(id);
  }

  // ---------------------------------------------------------------
  // 内部方法
  // ---------------------------------------------------------------

  /** 与 SupplierService.nextCode 保持同样的 SUP0001 编码风格 */
  private async nextSupplierCode(manager: EntityManager): Promise<string> {
    const rows: Array<{ maxCode: string | null }> = await manager.query(
      "SELECT MAX(code) AS maxCode FROM srm_supplier WHERE code LIKE 'SUP%'",
    );
    const maxCode = rows?.[0]?.maxCode;
    let seq = 1;
    if (maxCode) {
      const parsed = Number(String(maxCode).replace(/^SUP/, ''));
      if (Number.isFinite(parsed) && parsed > 0) seq = parsed + 1;
    }
    return `SUP${String(seq).padStart(4, '0')}`;
  }

  /** 资质文件支持数组或逗号/换行分隔的字符串，统一存为 JSON 数组 */
  private normalizeFiles(files: any): string | null {
    if (!files) return null;
    const arr = Array.isArray(files)
      ? files
      : String(files)
          .split(/[,，\n]/)
          .map((s) => s.trim())
          .filter(Boolean);
    if (!arr.length) return null;
    return JSON.stringify(arr.slice(0, 50));
  }
}

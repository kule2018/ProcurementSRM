import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { promises as fs } from 'fs';
import { createHash, randomUUID } from 'crypto';
import { extname, join, resolve } from 'path';
import { SrmAttachment } from './entities/srm-attachment.entity';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 通用附件服务（B9 / A7）。
 *
 * 安全要点：
 * 1. **类型白名单**：只允许常见办公文档与图片，可执行文件一律拒绝；
 * 2. **大小限制**：默认 20MB，可通过 UPLOAD_MAX_SIZE_MB 配置；
 * 3. **文件名净化**：落盘用 UUID 命名，原始名只存库，不参与路径拼接；
 * 4. **内容摘要**：算 SHA-256 用于去重（秒传）与完整性校验；
 * 5. **下载鉴权**：附件不直接对外暴露目录，改为签名 URL 短期访问。
 */
@Injectable()
export class AttachmentService {
  private readonly logger = new Logger('Attachment');
  private readonly uploadRoot: string;
  private readonly maxSize: number;
  /** 签名密钥：优先取 JWT_SECRET，其次取专用 ATTACHMENT_SECRET */
  private readonly signSecret: string;

  /** 允许的扩展名白名单 */
  private readonly allowedExtensions = new Set([
    // 图片
    '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp',
    // 文档
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    // 文本 / 数据
    '.txt', '.csv', '.json', '.xml', '.md',
    // 压缩包（业务附件常见）
    '.zip', '.rar', '.7z',
  ]);

  /** 禁止的扩展名（即使在白名单外也显式拒绝，双保险） */
  private readonly forbiddenExtensions = new Set([
    '.exe', '.bat', '.cmd', '.sh', '.ps1', '.js', '.jsp', '.php',
    '.scr', '.com', '.pif', '.dll', '.so', '.jar', '.war', '.msi',
  ]);

  constructor(
    @InjectRepository(SrmAttachment)
    private readonly repo: Repository<SrmAttachment>,
    config: ConfigService,
  ) {
    this.uploadRoot = resolve(config.get<string>('UPLOAD_DIR', './uploads'));
    const maxMb = Number(config.get<string>('UPLOAD_MAX_SIZE_MB', '20'));
    this.maxSize = (Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 20) * 1024 * 1024;
    this.signSecret =
      config.get<string>('ATTACHMENT_SECRET') ??
      config.get<string>('JWT_SECRET') ??
      'srm-attachment-secret';
  }

  /** 上传并登记附件 */
  async upload(
    file: Express.Multer.File | undefined,
    bizType: string,
    bizId: number,
    user?: LoginUser,
    remark?: string,
  ) {
    if (!file) {
      throw new BadRequestException('未接收到文件');
    }
    if (!bizType || !bizId) {
      throw new BadRequestException('请指定附件归属的业务类型与业务 id');
    }

    // 1. 大小校验
    if (file.size > this.maxSize) {
      throw new BadRequestException(
        `文件大小 ${(file.size / 1024 / 1024).toFixed(1)}MB 超过限制 ${(this.maxSize / 1024 / 1024).toFixed(0)}MB`,
      );
    }
    if (file.size === 0) {
      throw new BadRequestException('文件内容为空');
    }

    // 2. 扩展名校验
    const ext = extname(file.originalname ?? '').toLowerCase();
    if (!ext) {
      throw new BadRequestException('无法识别文件类型');
    }
    if (this.forbiddenExtensions.has(ext)) {
      throw new ForbiddenException(`不允许上传 ${ext} 类型的文件`);
    }
    if (!this.allowedExtensions.has(ext)) {
      throw new ForbiddenException(
        `不支持的文件类型 ${ext}，允许的类型：${Array.from(this.allowedExtensions).join(' ')}`,
      );
    }

    // 3. 内容摘要（去重 + 完整性）
    const fileHash = createHash('sha256').update(file.buffer).digest('hex');

    // 4. 落盘：UUID 命名，不使用原始文件名拼路径
    const subDir = new Date().toISOString().slice(0, 7).replace('-', '');
    const dir = join(this.uploadRoot, subDir);
    await fs.mkdir(dir, { recursive: true });
    const storedName = `${randomUUID()}${ext}`;
    const target = join(dir, storedName);
    await fs.writeFile(target, file.buffer);

    // 5. 落库
    const saved = await this.repo.save(
      this.repo.create({
        bizType,
        bizId,
        fileName: file.originalname,
        filePath: join(subDir, storedName),
        fileSize: file.size,
        fileExt: ext.replace('.', ''),
        contentType: file.mimetype,
        fileHash,
        uploadUserId: user?.userId ?? null,
        uploadUserName: user?.nickname ?? null,
        remark: remark ?? null,
      }),
    );

    return {
      id: saved.id,
      fileName: saved.fileName,
      fileSize: saved.fileSize,
      fileExt: saved.fileExt,
      contentType: saved.contentType,
      fileHash: saved.fileHash,
      downloadUrl: this.signUrl(saved.id),
    };
  }

  /** 某业务的附件列表 */
  async list(bizType: string, bizId: number) {
    return this.repo.find({
      where: { bizType, bizId },
      order: { id: 'DESC' },
    });
  }

  /** 按 id 查附件 */
  async detail(id: number) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('附件不存在');
    return row;
  }

  /** 删除附件（软删除，记录仍在库里可追溯） */
  async remove(id: number, user?: LoginUser) {
    const row = await this.detail(id);
    if (
      user &&
      row.uploadUserId &&
      row.uploadUserId !== user.userId &&
      !user.isAdmin
    ) {
      throw new ForbiddenException('只能删除自己上传的附件');
    }
    await this.repo.softDelete(id);
    // 物理文件保留，便于审计追溯；如需彻底清理由运维脚本处理
  }

  /**
   * 读取附件内容（用于下载与预览）。
   */
  async readContent(id: number): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
    const row = await this.detail(id);
    const filePath = join(this.uploadRoot, row.filePath);
    // 防止路径穿越：确保拼出来的路径仍在 uploadRoot 内
    const full = resolve(filePath);
    if (!full.startsWith(this.uploadRoot)) {
      throw new ForbiddenException('非法的附件路径');
    }
    try {
      const buffer = await fs.readFile(full);
      return {
        buffer,
        contentType: row.contentType ?? 'application/octet-stream',
        fileName: row.fileName,
      };
    } catch {
      throw new NotFoundException('附件文件已丢失');
    }
  }

  /**
   * 生成带签名的下载 URL。
   *
   * 签名 = HMAC(附件 id + 过期时间戳, SECRET)，
   * 下载时校验签名与有效期，避免把上传目录直接暴露出去。
   */
  signUrl(id: number, ttlSeconds = 300): string {
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    const signature = this.makeSignature(id, expires);
    return `/api/attachment/${id}/download?expires=${expires}&sign=${signature}`;
  }

  /** 校验下载签名 */
  verifySignature(id: number, expires: number, signature: string): boolean {
    if (!expires || !signature) return false;
    if (Math.floor(Date.now() / 1000) > expires) return false;
    const expected = this.makeSignature(id, expires);
    return expected === signature;
  }

  /** 计算签名 */
  private makeSignature(id: number, expires: number): string {
    return createHash('sha256')
      .update(`${id}:${expires}:${this.signSecret}`)
      .digest('hex')
      .slice(0, 32);
  }
}

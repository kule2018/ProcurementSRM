import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join, resolve } from 'path';

/**
 * 对象存储抽象（F3）。
 *
 * 目标：**附件不再依赖单机本地磁盘**，同一套接口既能落本地，也能落 S3 兼容对象存储
 * （MinIO / 阿里云 OSS / 腾讯云 COS 都提供 S3 兼容协议）。
 *
 * 实现方式：不引入 aws-sdk（避免大依赖与版本冲突），
 * 而是用标准 `fetch` + AWS Signature V4 自行签名，S3 兼容服务都能识别。
 *
 * 驱动选择（配置项 STORAGE_DRIVER）：
 * - `local`：落本地目录（默认，零依赖，适合单机部署）
 * - `s3`：落 S3 兼容对象存储（生产多实例部署建议）
 */
export interface StorageDriver {
  /** 写入，返回存储 key */
  put(key: string, buffer: Buffer, contentType?: string): Promise<string>;
  /** 读取 */
  get(key: string): Promise<Buffer>;
  /** 删除 */
  remove(key: string): Promise<void>;
  /** 是否存在 */
  exists(key: string): Promise<boolean>;
  /** 临时访问地址（签名 URL）；local 驱动返回内部下载接口 */
  signedUrl(key: string, expiresInSeconds: number, downloadName?: string): Promise<string>;
}

/** 本地磁盘驱动 */
class LocalStorageDriver implements StorageDriver {
  constructor(private readonly root: string) {}

  private fullPath(key: string): string {
    const full = resolve(join(this.root, key));
    if (!full.startsWith(this.root)) {
      throw new Error('非法的存储路径');
    }
    return full;
  }

  async put(key: string, buffer: Buffer): Promise<string> {
    const target = this.fullPath(key);
    await fs.mkdir(join(target, '..'), { recursive: true });
    await fs.writeFile(target, buffer);
    return key;
  }

  async get(key: string): Promise<Buffer> {
    try {
      return await fs.readFile(this.fullPath(key));
    } catch {
      throw new Error('文件不存在');
    }
  }

  async remove(key: string): Promise<void> {
    try {
      await fs.unlink(this.fullPath(key));
    } catch {
      // 文件不存在视为已删除
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.fullPath(key));
      return true;
    } catch {
      return false;
    }
  }

  async signedUrl(key: string): Promise<string> {
    // local 驱动的签名下载由 AttachmentService 统一处理，这里返回内部路径
    return `/api/attachment/raw/${encodeURIComponent(key)}`;
  }
}

/** S3 兼容对象存储驱动（AWS Signature V4） */
class S3StorageDriver implements StorageDriver {
  constructor(
    private readonly endpoint: string,
    private readonly bucket: string,
    private readonly region: string,
    private readonly accessKeyId: string,
    private readonly secretAccessKey: string,
  ) {}

  private endpointUrl(): string {
    return this.endpoint.replace(/\/+$/, '');
  }

  /** 生成 AWS Signature V4 签名头 */
  private async sign(
    method: string,
    path: string,
    query: Record<string, string>,
    payload: Buffer,
    contentType: string,
  ): Promise<Record<string, string>> {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = createHash('sha256').update(payload).digest('hex');

    const canonicalUri = path
      .split('/')
      .map((seg) => encodeURIComponent(decodeURIComponent(seg)))
      .join('/');

    const sortedKeys = Object.keys(query).sort();
    const canonicalQuery = sortedKeys
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
      .join('&');

    const canonicalHeaders = `host:${this.hostHeader()}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const kDate = this.hmac(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = this.hmac(kDate, this.region);
    const kService = this.hmac(kRegion, 's3');
    const kSigning = this.hmac(kService, 'aws4_request');
    const signature = this.hmac(kSigning, stringToSign, 'hex');

    return {
      Authorization: `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      'Content-Type': contentType,
    };
  }

  private hostHeader(): string {
    try {
      return new URL(this.endpointUrl()).host;
    } catch {
      return this.endpointUrl().replace(/^https?:\/\//, '');
    }
  }

  private hmac(key: string | Buffer, data: string, encoding?: 'hex'): string {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createHmac } = require('crypto');
    const h = createHmac('sha256', key as any);
    h.update(data, 'utf8');
    return encoding === 'hex' ? h.digest('hex') : h.digest();
  }

  private objectPath(key: string): string {
    return `/${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async put(key: string, buffer: Buffer, contentType = 'application/octet-stream'): Promise<string> {
    const path = this.objectPath(key);
    const headers = await this.sign('PUT', path, {}, buffer, contentType);
    const resp = await fetch(`${this.endpointUrl()}${path}`, {
      method: 'PUT',
      headers,
      body: buffer as any,
    });
    if (!resp.ok) {
      throw new Error(`对象存储写入失败：HTTP ${resp.status} ${await resp.text()}`);
    }
    return key;
  }

  async get(key: string): Promise<Buffer> {
    const path = this.objectPath(key);
    const headers = await this.sign('GET', path, {}, Buffer.alloc(0), 'application/octet-stream');
    const resp = await fetch(`${this.endpointUrl()}${path}`, { method: 'GET', headers });
    if (!resp.ok) {
      throw new Error(`对象存储读取失败：HTTP ${resp.status}`);
    }
    return Buffer.from(await resp.arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    const path = this.objectPath(key);
    const headers = await this.sign('DELETE', path, {}, Buffer.alloc(0), 'application/octet-stream');
    await fetch(`${this.endpointUrl()}${path}`, { method: 'DELETE', headers });
  }

  async exists(key: string): Promise<boolean> {
    const path = this.objectPath(key);
    const headers = await this.sign('HEAD', path, {}, Buffer.alloc(0), 'application/octet-stream');
    const resp = await fetch(`${this.endpointUrl()}${path}`, { method: 'HEAD', headers });
    return resp.ok;
  }

  async signedUrl(key: string, expiresInSeconds: number, downloadName?: string): Promise<string> {
    const path = this.objectPath(key);
    const query: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${this.accessKeyId}/${new Date()
        .toISOString()
        .replace(/[:-]|\.\d{3}/g, '')
        .slice(0, 8)}/${this.region}/s3/aws4_request`,
      'X-Amz-Date': new Date().toISOString().replace(/[:-]|\.\d{3}/g, ''),
      'X-Amz-Expires': String(expiresInSeconds),
      'X-Amz-SignedHeaders': 'host',
    };
    if (downloadName) {
      query['response-content-disposition'] =
        `attachment; filename="${encodeURIComponent(downloadName)}"`;
    }
    const canonicalQuery = Object.keys(query)
      .sort()
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
      .join('&');
    return `${this.endpointUrl()}${path}?${canonicalQuery}`;
  }
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger('Storage');
  private readonly driver: StorageDriver;

  constructor(private readonly config: ConfigService) {
    const driver = (config.get<string>('STORAGE_DRIVER', 'local') || 'local').toLowerCase();
    if (driver === 's3') {
      this.driver = new S3StorageDriver(
        config.get<string>('S3_ENDPOINT', ''),
        config.get<string>('S3_BUCKET', 'srm'),
        config.get<string>('S3_REGION', 'us-east-1'),
        config.get<string>('S3_ACCESS_KEY_ID', ''),
        config.get<string>('S3_SECRET_ACCESS_KEY', ''),
      );
      this.logger.log('对象存储驱动：S3 兼容');
    } else {
      const root = resolve(config.get<string>('UPLOAD_DIR', './uploads'));
      this.driver = new LocalStorageDriver(root);
      this.logger.log(`对象存储驱动：本地目录 ${root}`);
    }
  }

  /** 生成存储 key：按年月分目录 + 随机名 */
  buildKey(originalName: string, ext?: string): string {
    const sub = new Date().toISOString().slice(0, 7).replace('-', '');
    const suffix = ext ?? '';
    return `${sub}/${randomUUID()}${suffix}`;
  }

  async put(key: string, buffer: Buffer, contentType?: string): Promise<string> {
    return this.driver.put(key, buffer, contentType);
  }

  async get(key: string): Promise<Buffer> {
    return this.driver.get(key);
  }

  async remove(key: string): Promise<void> {
    return this.driver.remove(key);
  }

  async exists(key: string): Promise<boolean> {
    return this.driver.exists(key);
  }

  async signedUrl(key: string, expiresInSeconds = 300, downloadName?: string): Promise<string> {
    return this.driver.signedUrl(key, expiresInSeconds, downloadName);
  }

  /** 当前驱动名（用于健康检查展示） */
  get driverName(): string {
    return this.config.get<string>('STORAGE_DRIVER', 'local');
  }
}

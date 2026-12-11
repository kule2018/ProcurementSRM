import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import { join, extname, resolve } from 'path';
import { randomUUID } from 'crypto';

@Injectable()
export class FileService {
  private readonly uploadRoot: string;

  constructor(config: ConfigService) {
    this.uploadRoot = resolve(config.get<string>('UPLOAD_DIR', './uploads'));
  }

  async upload(file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('未接收到文件');
    }
    const subDir = new Date().toISOString().slice(0, 7).replace('-', '');
    const dir = join(this.uploadRoot, subDir);
    await fs.mkdir(dir, { recursive: true });

    const ext = extname(file.originalname) || '';
    const storedName = `${randomUUID()}${ext}`;
    const target = join(dir, storedName);
    await fs.writeFile(target, file.buffer);

    return {
      originalName: file.originalname,
      fileName: storedName,
      path: `/uploads/${subDir}/${storedName}`,
      size: file.size,
      mimeType: file.mimetype,
    };
  }

  /** 列出已上传文件：uploads 下按 YYYYMM 分目录存放 */
  async list() {
    const out: Array<{
      fileName: string;
      path: string;
      size: number;
      uploadTime: string;
    }> = [];

    let months: string[] = [];
    try {
      months = (await fs.readdir(this.uploadRoot, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      return out; // 目录还不存在
    }

    for (const month of months) {
      let names: string[] = [];
      try {
        names = await fs.readdir(join(this.uploadRoot, month));
      } catch {
        continue;
      }
      for (const name of names) {
        try {
          const stat = await fs.stat(join(this.uploadRoot, month, name));
          if (!stat.isFile()) continue;
          out.push({
            fileName: name,
            path: `/uploads/${month}/${name}`,
            size: stat.size,
            uploadTime: stat.mtime.toISOString(),
          });
        } catch {
          // 单个文件读取失败不影响列表
        }
      }
    }
    return out.sort((a, b) => b.uploadTime.localeCompare(a.uploadTime));
  }
}

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    cors: true,
  });

  const config = app.get(ConfigService);
  const port = Number(config.get<string>('PORT', '3000'));

  // CORS 白名单
  const origins = (config.get<string>('CORS_ORIGIN', '') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins.length ? origins : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // 静态资源：文件上传目录
  const uploadDir = config.get<string>('UPLOAD_DIR', './uploads');
  if (!existsSync(uploadDir)) {
    mkdirSync(uploadDir, { recursive: true });
  }
  app.useStaticAssets(join(process.cwd(), uploadDir), { prefix: '/uploads/' });

  // 全局管道与异常过滤器
  app.useGlobalPipes(
    new ValidationPipe({ transform: true, whitelist: false, forbidNonWhitelisted: false }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  // Swagger 接口文档
  const swaggerConfig = new DocumentBuilder()
    .setTitle('SRM 采购协同系统 API')
    .setDescription('供应商管理 · 采购寻源 · 合同订单 · 收货 · AI 多 Agent')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api-docs', app, document);

  await app.listen(port);
  console.log(`[SRM NestJS] 业务后端已启动: http://localhost:${port}`);
  console.log(`[SRM NestJS] 接口文档: http://localhost:${port}/api-docs`);
}

bootstrap();

/**
 * 端到端冒烟测试。
 *
 * 需要一个可连接的 MySQL（建议用 docker-compose 起一套），
 * 环境变量 DB_* 指向它；未配置时整组测试跳过。
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/all-exceptions.filter';

const hasDb =
  !!process.env.DB_HOST &&
  !!process.env.DB_DATABASE &&
  process.env.E2E !== 'false';

describe('SRM e2e (需要真实 MySQL)', () => {
  let app: INestApplication;
  let token = '';
  let adminToken = '';

  beforeAll(async () => {
    if (!hasDb) {
      // eslint-disable-next-line no-console
      console.warn('[e2e] 未配置 DB_HOST/DB_DATABASE，跳过端到端测试');
      return;
    }
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  it('健康检查可用', async () => {
    if (!hasDb) return;
    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it('未登录访问业务接口返回 401', async () => {
    if (!hasDb) return;
    await request(app.getHttpServer()).get('/api/srm/supplier/page').expect(401);
  });

  it('登录成功并拿到 token', async () => {
    if (!hasDb) return;
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: '123456' })
      .expect(200);

    expect(res.body.code).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    adminToken = res.body.data.token;
  });

  it('错误密码登录被拒绝', async () => {
    if (!hasDb) return;
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'wrong-password' });
    expect(res.body.code).not.toBe(200);
  });

  it('带 token 可访问供应商列表', async () => {
    if (!hasDb) return;
    await request(app.getHttpServer())
      .get('/api/srm/supplier/page')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('带 token 可访问看板与待办', async () => {
    if (!hasDb) return;
    await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/portal/todo')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('导出接口返回 xlsx 文件流', async () => {
    if (!hasDb) return;
    const res = await request(app.getHttpServer())
      .get('/api/fulfillment/order/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('普通用户不能审批采购申请', async () => {
    if (!hasDb) return;
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'buyer01', password: '123456' })
      .expect(200);
    token = login.body.data.token;

    const res = await request(app.getHttpServer())
      .post('/api/sourcing/request/1/approve')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.body.code).not.toBe(200);
  });
});

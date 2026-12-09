import { existsSync } from 'node:fs';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { migrate } from '../../src/migrate.js';

if (existsSync('.env')) process.loadEnvFile('.env');

// Uses a dedicated database because every test truncates the tasks table.
const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Point it at a disposable PostgreSQL database (see README).',
  );
}

let pool: pg.Pool;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  await migrate(url);
  pool = new pg.Pool({ connectionString: url });
  app = createApp(pool);
});

beforeEach(async () => {
  await pool.query('TRUNCATE tasks RESTART IDENTITY');
});

afterAll(async () => {
  await pool?.end();
});

describe('tasks API against PostgreSQL', () => {
  it('reports ready when the database is reachable', async () => {
    const res = await request(app).get('/ready');
    expect(res.status).toBe(200);
  });

  it('supports the full CRUD lifecycle', async () => {
    const created = await request(app)
      .post('/api/tasks')
      .send({ title: 'Write a Dockerfile', description: 'multi-stage' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      id: 1,
      title: 'Write a Dockerfile',
      description: 'multi-stage',
      completed: false,
    });
    expect(Date.parse(created.body.createdAt)).not.toBeNaN();

    const list = await request(app).get('/api/tasks');
    expect(list.body).toHaveLength(1);

    const updated = await request(app).put('/api/tasks/1').send({ completed: true });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ title: 'Write a Dockerfile', completed: true });

    const fetched = await request(app).get('/api/tasks/1');
    expect(fetched.body.completed).toBe(true);

    expect((await request(app).delete('/api/tasks/1')).status).toBe(204);
    expect((await request(app).get('/api/tasks/1')).status).toBe(404);
  });

  it('treats SQL in input as plain data', async () => {
    const title = "'); DROP TABLE tasks; --";
    const res = await request(app).post('/api/tasks').send({ title });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe(title);
    expect((await request(app).get('/api/tasks')).body).toHaveLength(1);
  });

  it('is idempotent when migrations run again', async () => {
    await expect(migrate(url)).resolves.toEqual([]);
  });
});

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import type { Db } from '../../src/db.js';

// A fake Db lets us exercise routing, validation and error handling without PostgreSQL.
function fakeDb(impl: (text: string, values?: unknown[]) => unknown) {
  const query = vi.fn(async (text: string, values?: unknown[]) => impl(text, values));
  return { db: { query } as unknown as Db, query };
}

const row = {
  id: 1,
  title: 'Learn CI',
  description: '',
  completed: false,
  created_at: new Date('2026-01-01T00:00:00Z'),
};

describe('health and readiness', () => {
  it('GET /health returns ok without touching the database', async () => {
    const { db, query } = fakeDb(() => ({ rows: [] }));
    const res = await request(createApp(db)).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(query).not.toHaveBeenCalled();
  });

  it('GET /ready returns 200 when the database responds', async () => {
    const { db } = fakeDb(() => ({ rows: [{ '?column?': 1 }] }));
    const res = await request(createApp(db)).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready' });
  });

  it('GET /ready returns 503 when the database is unreachable', async () => {
    const { db } = fakeDb(() => {
      throw new Error('connect ECONNREFUSED');
    });
    const res = await request(createApp(db)).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });
});

describe('tasks routes', () => {
  it('maps database rows to the API shape', async () => {
    const { db } = fakeDb(() => ({ rows: [row] }));
    const res = await request(createApp(db)).get('/api/tasks/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 1,
      title: 'Learn CI',
      description: '',
      completed: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('uses parameterized queries for inserts', async () => {
    const { db, query } = fakeDb(() => ({ rows: [row] }));
    const res = await request(createApp(db)).post('/api/tasks').send({ title: 'Learn CI' });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe('/api/tasks/1');
    const [sql, values] = query.mock.calls[0]!;
    expect(sql).toContain('VALUES ($1, $2, $3)');
    expect(values).toEqual(['Learn CI', '', false]);
  });

  it('returns 400 with details for invalid input and skips the database', async () => {
    const { db, query } = fakeDb(() => ({ rows: [] }));
    const res = await request(createApp(db)).post('/api/tasks').send({ completed: 'no' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    expect(res.body.details).toContain('title must be a non-empty string');
    expect(query).not.toHaveBeenCalled();
  });

  it('returns 400 for malformed JSON', async () => {
    const { db } = fakeDb(() => ({ rows: [] }));
    const res = await request(createApp(db))
      .post('/api/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Malformed JSON body' });
  });

  it('returns 400 for a non-numeric id', async () => {
    const { db } = fakeDb(() => ({ rows: [] }));
    const res = await request(createApp(db)).get('/api/tasks/abc');
    expect(res.status).toBe(400);
  });

  it('returns 404 when a task does not exist', async () => {
    const { db } = fakeDb(() => ({ rows: [], rowCount: 0 }));
    const app = createApp(db);
    expect((await request(app).get('/api/tasks/99')).status).toBe(404);
    expect((await request(app).put('/api/tasks/99').send({ completed: true })).status).toBe(404);
    expect((await request(app).delete('/api/tasks/99')).status).toBe(404);
  });

  it('returns 500 without leaking internals on unexpected errors', async () => {
    const { db } = fakeDb(() => {
      throw new Error('relation "tasks" does not exist');
    });
    const res = await request(createApp(db)).get('/api/tasks');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });
});

it('returns 404 JSON for unknown routes', async () => {
  const { db } = fakeDb(() => ({ rows: [] }));
  const res = await request(createApp(db)).get('/nope');
  expect(res.status).toBe(404);
  expect(res.body.error).toMatch(/not found/);
});

import { Router } from 'express';
import type { Db } from '../db.js';
import { HttpError } from '../errors.js';
import { parseCreateTask, parseId, parseUpdateTask } from './validation.js';

interface TaskRow {
  id: number;
  title: string;
  description: string;
  completed: boolean;
  created_at: Date;
}

function toTask(row: TaskRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    completed: row.completed,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = 'id, title, description, completed, created_at';

// Express 5 forwards rejected promises from async handlers to the error handler.
export function tasksRouter(db: Db): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const { rows } = await db.query<TaskRow>(`SELECT ${COLUMNS} FROM tasks ORDER BY id`);
    res.json(rows.map(toTask));
  });

  router.get('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const { rows } = await db.query<TaskRow>(`SELECT ${COLUMNS} FROM tasks WHERE id = $1`, [id]);
    if (!rows[0]) throw new HttpError(404, `Task ${id} not found`);
    res.json(toTask(rows[0]));
  });

  router.post('/', async (req, res) => {
    const input = parseCreateTask(req.body);
    const { rows } = await db.query<TaskRow>(
      `INSERT INTO tasks (title, description, completed) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
      [input.title, input.description, input.completed],
    );
    const task = toTask(rows[0]!);
    res.status(201).location(`/api/tasks/${task.id}`).json(task);
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const input = parseUpdateTask(req.body);
    const { rows } = await db.query<TaskRow>(
      `UPDATE tasks
          SET title       = COALESCE($2, title),
              description = COALESCE($3, description),
              completed   = COALESCE($4, completed)
        WHERE id = $1
        RETURNING ${COLUMNS}`,
      [id, input.title ?? null, input.description ?? null, input.completed ?? null],
    );
    if (!rows[0]) throw new HttpError(404, `Task ${id} not found`);
    res.json(toTask(rows[0]));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const { rowCount } = await db.query('DELETE FROM tasks WHERE id = $1', [id]);
    if (!rowCount) throw new HttpError(404, `Task ${id} not found`);
    res.status(204).end();
  });

  return router;
}

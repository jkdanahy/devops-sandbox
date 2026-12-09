import express from 'express';
import type { Db } from './db.js';
import { errorHandler, notFoundHandler } from './errors.js';
import { logger } from './logger.js';
import { tasksRouter } from './tasks/routes.js';

// Builds the Express app without listening on a port, so tests can drive it directly.
export function createApp(db: Db): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      logger.info('request', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Number(process.hrtime.bigint() - start) / 1e6,
      });
    });
    next();
  });

  // Liveness: the process is up and serving HTTP. Does not touch the database.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  // Readiness: the app can reach its database and should receive traffic.
  app.get('/ready', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ready' });
    } catch (err) {
      logger.warn('Readiness check failed', {
        err: err instanceof Error ? err.message : String(err),
      });
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use('/api/tasks', tasksRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

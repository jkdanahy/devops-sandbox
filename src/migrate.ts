import './env.js';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { config } from './config.js';
import { logger } from './logger.js';

// migrations/ sits at the project root, one level above both src/ and dist/.
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '..', 'migrations');

// Applies each migrations/*.sql file once, in filename order, each in its own transaction.
export async function migrate(connectionString: string): Promise<string[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    const done = new Set(
      (await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map(
        (r) => r.name,
      ),
    );
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
      logger.info('Applied migration', { file });
      applied.push(file);
    }
    return applied;
  } finally {
    await client.end();
  }
}

// Run only when executed directly (not when imported by tests).
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  migrate(config.databaseUrl)
    .then((applied) => {
      logger.info('Migrations complete', { applied: applied.length });
    })
    .catch((err: unknown) => {
      logger.error('Migration failed', { err: err instanceof Error ? err.message : String(err) });
      process.exitCode = 1;
    });
}

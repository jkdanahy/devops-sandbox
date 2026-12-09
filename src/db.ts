import pg from 'pg';
import type { QueryResult, QueryResultRow } from 'pg';
import { logger } from './logger.js';

// The subset of pg.Pool the app uses. Keeping it narrow lets unit tests pass a fake.
export interface Db {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>>;
}

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, max: 10 });
  // Without this handler an idle client error (e.g. DB restart) crashes the process.
  pool.on('error', (err) =>
    logger.error('Unexpected idle database client error', { err: err.message }),
  );
  return pool;
}

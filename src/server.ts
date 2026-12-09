import './env.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { createPool } from './db.js';
import { logger } from './logger.js';

const pool = createPool(config.databaseUrl);
const app = createApp(pool);

const server = app.listen(config.port, config.host, () => {
  logger.info('Server listening', { host: config.host, port: config.port });
});

server.on('error', (err) => {
  logger.error('Server failed to start', { err: err.message });
  process.exit(1);
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutdown started', { signal });

  // Force exit if connections don't drain in time.
  const timer = setTimeout(() => {
    logger.error('Shutdown timed out, forcing exit', { timeoutMs: config.shutdownTimeoutMs });
    process.exit(1);
  }, config.shutdownTimeoutMs);
  timer.unref();

  try {
    // Stop accepting new connections and wait for in-flight requests.
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    server.closeIdleConnections();
    await pool.end();
    logger.info('Shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error('Error during shutdown', {
      err: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

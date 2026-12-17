import { config } from './config/index.js';
import { createDatabase } from './db/index.js';
import { createApp } from './app.js';
import { createReservationWorker } from './workers/reservationWorker.js';

async function initDatabaseWithDevFallback() {
  if (config.databaseUrl && !/^postgres(?:ql)?:\/\//i.test(config.databaseUrl)) {
    throw new Error(
      `Invalid DATABASE_URL: must start with postgresql:// or postgres:// (received "${config.databaseUrl.slice(0, 24)}..."). Check Render Environment Variables.`
    );
  }
  let db = createDatabase();
  try {
    await db.init();
    return db;
  } catch (err) {
    if (config.databaseUrl && config.nodeEnv !== 'production' && err?.code === 'ENOTFOUND') {
      console.warn(
        `[FlashDrop API] Warning: Could not resolve remote PostgreSQL host (${err.hostname}) from local DNS. Falling back to local SQLite for development.`
      );
      await db.close().catch(() => {});
      db = createDatabase({ databaseUrl: '', sqlitePath: config.sqlitePath });
      await db.init();
      return db;
    }
    throw err;
  }
}

async function startServer() {
  const db = await initDatabaseWithDevFallback();
  const worker = createReservationWorker(db, config.expiryWorkerIntervalMs);
  worker.start();

  const app = createApp(db);
  const server = app.listen(config.port, () => {
    console.log(
      `[FlashDrop API] Running on http://localhost:${config.port} (db: ${db.engine})`
    );
  });

  const shutdown = async () => {
    worker.stop();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start FlashDrop server:', err);
  process.exit(1);
});

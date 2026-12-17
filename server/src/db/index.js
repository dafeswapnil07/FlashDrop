import { config } from '../config/index.js';
import { SqliteAdapter } from './sqliteAdapter.js';
import { PostgresAdapter } from './postgresAdapter.js';

export function createDatabase({
  databaseUrl = config.databaseUrl,
  sqlitePath = config.sqlitePath,
} = {}) {
  if (databaseUrl) {
    return new PostgresAdapter(databaseUrl);
  }
  return new SqliteAdapter(sqlitePath);
}

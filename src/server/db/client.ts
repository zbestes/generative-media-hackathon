import { mkdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { paths } from '../config/env';
import * as schema from './schema';

mkdirSync(paths.dataDir, { recursive: true });

export const sqlite = new Database(paths.dbFile);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle({ client: sqlite, schema });

export function runMigrations(): void {
  migrate(db, { migrationsFolder: paths.migrations });
}

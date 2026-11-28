import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { DATA_DIR, DB_PATH, MEDIA_DIR, MIGRATIONS_DIR } from '../config.ts';
import * as schema from './schema.ts';

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/** Opens and migrates a database. Pass ':memory:' in tests. */
export function createDb(path: string): Db {
  const client = new Database(path);
  client.pragma('journal_mode = WAL');
  client.pragma('foreign_keys = ON');
  const db = drizzle(client, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return db;
}

// Kept on globalThis so astro dev HMR reloads do not open extra connections.
const holder = globalThis as typeof globalThis & { __bookmarkDb?: Db };

/** Lazy singleton: importing this module neither creates data/ nor opens the database. */
export function getDb(): Db {
  if (!holder.__bookmarkDb) {
    mkdirSync(DATA_DIR, { recursive: true });
    mkdirSync(MEDIA_DIR, { recursive: true });
    holder.__bookmarkDb = createDb(DB_PATH);
  }
  return holder.__bookmarkDb;
}

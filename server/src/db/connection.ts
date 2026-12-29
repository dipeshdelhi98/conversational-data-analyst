import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

/** The API only ever holds a read-only handle; seeding uses its own connection. */
export function openReadOnly(path: string): DatabaseSync {
  if (!existsSync(path)) {
    throw new Error(`Database not found at ${path}. Run "npm run db:seed" first.`);
  }
  const db = new DatabaseSync(path, { readOnly: true });
  db.exec('PRAGMA query_only = ON');
  return db;
}

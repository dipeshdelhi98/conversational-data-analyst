import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../config.js';
import { createAndSeed } from './seedData.js';

const { databasePath } = loadConfig();
mkdirSync(dirname(databasePath), { recursive: true });
for (const suffix of ['', '-journal']) rmSync(databasePath + suffix, { force: true });

const db = new DatabaseSync(databasePath);
createAndSeed(db);
for (const table of ['branches', 'customers', 'onboarding_applications', 'transactions']) {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
  console.log(`${table.padEnd(24)} ${String(row?.['n'])} rows`);
}
db.close();
console.log(`Seeded ${databasePath}`);

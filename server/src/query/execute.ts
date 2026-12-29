import type { DatabaseSync } from 'node:sqlite';
import type { Row } from '@cda/shared';
import type { BuiltQuery } from './sqlBuilder.js';

export interface QueryOutcome {
  rows: Row[];
  truncated: boolean;
  durationMs: number;
}

export function executeQuery(db: DatabaseSync, query: BuiltQuery): QueryOutcome {
  const startedAt = performance.now();
  const rows = db.prepare(query.sql).all(...query.params) as Row[];
  return {
    rows: rows.slice(0, query.rowCap).map((row) => ({ ...row })),
    truncated: rows.length > query.rowCap,
    durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
  };
}

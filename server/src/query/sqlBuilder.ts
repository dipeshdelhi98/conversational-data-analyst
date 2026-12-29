import { CATALOG } from '../catalog/catalog.js';
import type { Dataset } from '../catalog/types.js';
import { MAX_ROWS, type ValidatedPlan } from './plan.js';

export interface BuiltQuery {
  sql: string;
  params: (string | number)[];
  /** Rows to return; the query asks for one more so truncation can be detected. */
  rowCap: number;
}

/**
 * Compiles a validated plan into one SELECT statement. SQL text comes only from the
 * catalog; every value that originated with the user is a bound parameter.
 */
export function buildQuery(plan: ValidatedPlan): BuiltQuery {
  const dataset: Dataset = CATALOG[plan.dataset];
  const params: (string | number)[] = [];
  const dimensionSql = (key: string) => dataset.dimensions[key]!.sql;

  const columns = [
    ...plan.dimensions.map((key) => `${dimensionSql(key)} AS "${key}"`),
    ...plan.metrics.map((key) => `${dataset.metrics[key]!.sql} AS "${key}"`),
  ];

  const where: string[] = [];
  for (const { dimension, values } of plan.filters) {
    where.push(`${dimensionSql(dimension)} IN (${values.map(() => '?').join(', ')})`);
    params.push(...values);
  }
  if (plan.dateFrom) {
    where.push(`${dataset.dateColumn} >= ?`);
    params.push(plan.dateFrom);
  }
  if (plan.dateTo) {
    where.push(`${dataset.dateColumn} <= ?`);
    params.push(plan.dateTo);
  }
  // For example, applications that were not rejected have no rejection reason.
  for (const key of plan.dimensions) where.push(`${dimensionSql(key)} IS NOT NULL`);

  const lines = [`SELECT ${columns.join(',\n       ')}`, `FROM ${dataset.from}`];
  if (where.length > 0) lines.push(`WHERE ${where.join('\n  AND ')}`);
  if (plan.dimensions.length > 0) {
    lines.push(`GROUP BY ${plan.dimensions.map((key) => `"${key}"`).join(', ')}`);
    lines.push(`ORDER BY ${orderBy(plan).join(', ')}`);
  }

  const rowCap = plan.limit ?? MAX_ROWS;
  lines.push('LIMIT ?');
  params.push(plan.limit ?? MAX_ROWS + 1);

  return { sql: lines.join('\n'), params, rowCap };
}

function orderBy(plan: ValidatedPlan): string[] {
  const order: string[] = [];
  // Time always reads left to right.
  if (plan.dimensions.includes('month')) order.push('"month" ASC');
  if (plan.sort && plan.sort.by !== 'month') {
    order.push(`"${plan.sort.by}" ${plan.sort.direction === 'asc' ? 'ASC' : 'DESC'} NULLS LAST`);
  } else if (!plan.dimensions.includes('month')) {
    order.push(`"${plan.metrics[0]!}" DESC NULLS LAST`);
  }
  // Tie-breakers keep results stable between runs.
  for (const key of plan.dimensions) {
    if (!order.some((term) => term.startsWith(`"${key}"`))) order.push(`"${key}" ASC`);
  }
  return order;
}

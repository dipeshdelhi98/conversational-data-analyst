import { describe, expect, it } from 'vitest';
import { UnsupportedQuestionError } from '../src/errors.js';
import { validatePlan } from '../src/query/plan.js';
import { buildQuery } from '../src/query/sqlBuilder.js';
import { createTestAnalyst, interpreterReturning } from './helpers.js';

const basePlan = {
  dataset: 'applications',
  metrics: ['application_count'],
  dimensions: ['branch'],
  filters: [],
  dateFrom: null,
  dateTo: null,
  sort: null,
  limit: null,
};
const INJECTION = `x'; DROP TABLE customers; --`;

describe('validatePlan: the boundary between the AI and the database', () => {
  it.each([
    ['raw SQL instead of a plan', 'SELECT * FROM customers'],
    ['an unknown dataset', { ...basePlan, dataset: 'sqlite_master' }],
    ['an unknown metric', { ...basePlan, metrics: ['COUNT(*); DROP TABLE customers'] }],
    ['an inherited property name', { ...basePlan, metrics: ['constructor'] }],
    ['an unknown dimension', { ...basePlan, dimensions: ['password'] }],
    ['a dimension from another dataset', { ...basePlan, dimensions: ['customer'] }],
    ['a filter value outside the allow-list', { ...basePlan, filters: [{ dimension: 'branch', values: [INJECTION] }] }],
    ['an impossible date', { ...basePlan, dateFrom: '2026-02-31' }],
    ['SQL in a date', { ...basePlan, dateTo: `2026-01-01' OR 1=1` }],
    ['an excessive limit', { ...basePlan, limit: 1_000_000 }],
    ['a reversed date range', { ...basePlan, dateFrom: '2026-02-01', dateTo: '2026-01-01' }],
  ])('rejects %s', (_name, plan) => {
    expect(() => validatePlan(plan)).toThrow(UnsupportedQuestionError);
  });

  it('drops a sort key that is not part of the query', () => {
    const { plan } = validatePlan({ ...basePlan, sort: { by: '1; DROP TABLE customers', direction: 'asc' } });
    expect(plan.sort).toBeNull();
  });

  it('adds supporting volumes to a rate', () => {
    const { plan } = validatePlan({ ...basePlan, metrics: ['rejection_rate'] });
    expect(plan.metrics).toEqual(['rejection_rate', 'rejected_count', 'decided_count']);
  });
});

describe('buildQuery', () => {
  it('binds every value and never inlines it', () => {
    const { plan } = validatePlan({
      ...basePlan,
      filters: [{ dimension: 'segment', values: ['retail', 'SME'] }],
      dateFrom: '2026-01-01',
      dateTo: '2026-03-31',
      limit: 5,
    });
    const { sql, params } = buildQuery(plan);
    expect(params).toEqual(['Retail', 'SME', '2026-01-01', '2026-03-31', 5]);
    for (const value of ['Retail', 'SME', '2026']) expect(sql).not.toContain(value);
  });
});

describe('a compromised or confused model', () => {
  it('cannot reach the database with a malicious plan', async () => {
    const { db, analyst } = createTestAnalyst(interpreterReturning({ ...basePlan, dimensions: [INJECTION] }));
    await expect(analyst.ask('anything')).rejects.toThrow(UnsupportedQuestionError);
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers').get()?.['n']).toBeGreaterThan(0);
  });
});

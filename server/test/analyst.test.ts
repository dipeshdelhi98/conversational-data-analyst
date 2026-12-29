import { describe, expect, it } from 'vitest';
import { FallbackInterpreter } from '../src/interpreter/withFallback.js';
import { RuleBasedInterpreter } from '../src/interpreter/ruleBased.js';
import { createTestAnalyst } from './helpers.js';

const { db, analyst } = createTestAnalyst();
const query = (sql: string) => db.prepare(sql).all().map((row) => ({ ...row }));

/** Expected values come from SQL written independently of the query builder. */
describe('the sample business questions', () => {
  it('shows monthly onboarding applications by customer segment', async () => {
    const result = await analyst.ask('Show monthly onboarding applications by customer segment.');
    const expected = query(`SELECT substr(submitted_on, 1, 7) AS month, segment, COUNT(*) AS application_count
                            FROM onboarding_applications GROUP BY 1, 2`);
    // Order within a month is a presentation choice, so compare contents only.
    const contents = (rows: object[]) => rows.map((row) => JSON.stringify(row)).sort();
    expect(contents(result.table.rows)).toEqual(contents(expected));
    expect(result.chart).toMatchObject({ type: 'line', series: [{ label: 'Retail' }, { label: 'SME' }, { label: 'Corporate' }] });
    expect(result.chart?.data).toHaveLength(24);
  });

  it('ranks branches by rejection rate', async () => {
    const result = await analyst.ask('Which branches have the highest rejection rate?');
    const expected = query(`
      SELECT (SELECT name FROM branches WHERE id = branch_id) AS branch,
             SUM(CASE status WHEN 'Rejected' THEN 1.0 ELSE 0 END) / COUNT(*) AS rate
      FROM onboarding_applications WHERE status IN ('Approved', 'Rejected')
      GROUP BY branch_id ORDER BY rate DESC`);
    expect(result.table.rows.map((row) => row['branch'])).toEqual(expected.map((row) => row['branch']));
    expect(result.table.rows[0]?.['rejection_rate']).toBeCloseTo(Number(expected[0]?.['rate']), 10);
    expect(result.answer).toContain(`${expected[0]?.['branch']} has the highest rejection rate`);
  });

  it('compares retail and SME onboarding volumes', async () => {
    const result = await analyst.ask('Compare retail and SME onboarding volumes.');
    expect(result.table.rows).toEqual(
      query(`SELECT segment, COUNT(*) AS application_count FROM onboarding_applications
             WHERE segment <> 'Corporate' GROUP BY segment ORDER BY 2 DESC`),
    );
    expect(result.kpis).toHaveLength(2);
  });

  it('lists the top five customers by completed transaction value', async () => {
    const result = await analyst.ask('Show the top five customers by transaction value.');
    const expected = query(`
      SELECT customer_id, SUM(amount_minor) / 100.0 AS total FROM transactions
      WHERE status = 'Completed' GROUP BY customer_id ORDER BY total DESC LIMIT 5`);
    expect(result.table.rows.map((row) => row['transaction_value'])).toEqual(expected.map((row) => row['total']));
    expect(result.table.rows).toHaveLength(5);
    expect(result.table.truncated).toBe(false);
  });
});

describe('interpretation', () => {
  it.each([
    ['applications last month', ['2026-11-01', '2026-11-30']],
    ['applications in the last 3 months', ['2026-10-01', '2026-12-31']],
    ['applications in Q2 2025', ['2025-04-01', '2025-06-30']],
    ['applications from March to June 2026', ['2026-03-01', '2026-06-30']],
    ['applications in February', ['2026-02-01', '2026-02-28']],
    ['applications before June 2025', ['2025-05-31']],
  ])('resolves the dates in "%s"', async (question, dates) => {
    const { explanation, warnings } = await analyst.ask(question);
    expect(explanation.params.slice(0, -1)).toEqual(dates);
    expect(warnings).toEqual([]);
  });

  it('treats a named branch as a filter', async () => {
    const { explanation } = await analyst.ask('Rejection rate at the Andheri branch');
    expect(explanation.params).toContain('Andheri');
    expect(explanation.sql).not.toContain('GROUP BY');
  });

  it('charts two requested measures together', async () => {
    const { chart } = await analyst.ask('Rejected vs approved applications by segment');
    expect(chart?.series.map((series) => series.label)).toEqual(['Rejected applications', 'Approved applications']);
  });

  it('says which words it ignored', async () => {
    const { warnings } = await analyst.ask('Rejection rate for the Mars branch');
    expect(warnings.join()).toContain('mars');
  });

  it.each(['What is the weather in Mumbai?', 'Delete all customers', 'Compare applications and transaction value'])(
    'declines "%s"',
    async (question) => {
      await expect(analyst.ask(question)).rejects.toMatchObject({ code: 'UNSUPPORTED_QUESTION' });
    },
  );

  it('explains an empty period', async () => {
    const result = await analyst.ask('Applications in 2030');
    expect(result.answer).toMatch(/^No onboarding applications matched/);
    expect(result.warnings.join()).toContain('covers 2025-01-01 to 2026-12-31');
  });

  it('falls back to the built-in interpreter when the AI provider fails', async () => {
    const failing = { name: 'AI', interpret: () => Promise.reject(new Error('timeout')) };
    const result = await createTestAnalyst(new FallbackInterpreter(failing, new RuleBasedInterpreter())).analyst.ask('How many customers?');
    expect(result.warnings.join()).toContain('unavailable');
    expect(result.table.rows).toHaveLength(1);
  });
});

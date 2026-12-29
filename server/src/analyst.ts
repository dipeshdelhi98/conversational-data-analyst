import type { DatabaseSync } from 'node:sqlite';
import type { CatalogInfo, ChatAnswer } from '@cda/shared';
import { CATALOG, SUGGESTED_QUESTIONS } from './catalog/catalog.js';
import type { QuestionInterpreter } from './interpreter/types.js';
import { present } from './presentation/present.js';
import { executeQuery } from './query/execute.js';
import { validatePlan } from './query/plan.js';
import { buildQuery } from './query/sqlBuilder.js';

/** The pipeline: question → plan → validated plan → SQL → rows → answer. */
export class Analyst {
  private readonly dataFrom: string;
  private readonly asOf: string;

  constructor(
    private readonly db: DatabaseSync,
    private readonly interpreter: QuestionInterpreter,
  ) {
    const read = db.prepare('SELECT value FROM metadata WHERE key = ?');
    this.dataFrom = String(read.get('data_from')?.['value']);
    this.asOf = String(read.get('data_as_of')?.['value']);
  }

  async ask(question: string): Promise<ChatAnswer> {
    const interpretation = await this.interpreter.interpret(question, { asOf: this.asOf });
    const { plan, warnings } = validatePlan(interpretation.plan);
    const query = buildQuery(plan);
    const { rows, truncated, durationMs } = executeQuery(this.db, query);
    const view = present(plan, rows, truncated);

    const allWarnings = [...interpretation.warnings, ...warnings];
    if ((plan.dateFrom && plan.dateFrom > this.asOf) || (plan.dateTo && plan.dateTo < this.dataFrom)) {
      allWarnings.push(`The sample data covers ${this.dataFrom} to ${this.asOf}.`);
    }
    if (truncated) allWarnings.push(`Only the first ${rows.length} rows are shown.`);

    return {
      question,
      answer: view.answer,
      kpis: view.kpis,
      chart: view.chart,
      table: { columns: view.columns, rows, truncated },
      warnings: allWarnings,
      explanation: {
        dataset: CATALOG[plan.dataset].label,
        tables: [...CATALOG[plan.dataset].tables],
        interpretation: view.interpretation,
        definitions: view.definitions,
        sql: query.sql,
        params: query.params,
        provider: interpretation.provider,
        rowCount: rows.length,
        durationMs,
      },
    };
  }

  describe(): CatalogInfo {
    return {
      asOf: this.asOf,
      provider: this.interpreter.name,
      datasets: Object.values(CATALOG).map((dataset) => ({
        id: dataset.id,
        label: dataset.label,
        description: dataset.description,
        metrics: Object.values(dataset.metrics).map((metric) => metric.label),
        dimensions: Object.values(dataset.dimensions).map((dimension) => dimension.label),
      })),
      suggestions: SUGGESTED_QUESTIONS,
    };
  }
}

import { z } from 'zod';
import { CATALOG } from '../catalog/catalog.js';
import { DATASET_IDS, type Dataset } from '../catalog/types.js';
import { UnsupportedQuestionError } from '../errors.js';

export const MAX_ROWS = 500;

const isoDate = z.string().refine(
  (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value),
  'must be a real date in YYYY-MM-DD form',
);

/** What an interpreter may ask for. It has no place to put SQL. */
export const queryPlanSchema = z.object({
  dataset: z.enum(DATASET_IDS),
  metrics: z.array(z.string()).min(1).max(4),
  dimensions: z.array(z.string()).max(2),
  filters: z.array(z.object({ dimension: z.string(), values: z.array(z.string()).min(1).max(20) })).max(6),
  dateFrom: isoDate.nullable(),
  dateTo: isoDate.nullable(),
  sort: z.object({ by: z.string(), direction: z.enum(['asc', 'desc']) }).nullable(),
  limit: z.number().int().min(1).max(MAX_ROWS).nullable(),
});

export type QueryPlan = z.infer<typeof queryPlanSchema>;

export interface ValidatedPlan extends QueryPlan {
  /** Metrics the user asked for that share the main metric's unit, so they can share an axis. */
  readonly chartMetrics: readonly string[];
  readonly validated: true;
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

/**
 * The trust boundary. Plans may come from a language model, so every identifier and
 * filter value is checked against the catalog before any SQL is built.
 */
export function validatePlan(input: unknown): { plan: ValidatedPlan; warnings: string[] } {
  const parsed = queryPlanSchema.safeParse(input);
  if (!parsed.success) {
    throw new UnsupportedQuestionError('I could not turn that question into a valid query. Try rephrasing it.');
  }
  const plan = parsed.data;
  const dataset: Dataset = CATALOG[plan.dataset];
  const warnings: string[] = [];

  const metrics = unique(plan.metrics);
  const dimensions = unique(plan.dimensions);
  for (const key of metrics) assertKnown(dataset.metrics, key, 'measure', dataset);
  for (const key of dimensions) assertKnown(dataset.dimensions, key, 'breakdown', dataset);

  const filters = plan.filters.map((filter) => {
    assertKnown(dataset.dimensions, filter.dimension, 'filter', dataset);
    const { label, values: allowed } = dataset.dimensions[filter.dimension]!;
    if (!allowed) throw new UnsupportedQuestionError(`Filtering by ${label.toLowerCase()} is not supported.`);
    const values = unique(filter.values).map((value) => {
      const match = allowed.find((candidate) => candidate.toLowerCase() === value.trim().toLowerCase());
      if (!match) {
        throw new UnsupportedQuestionError(
          `I don't recognise that ${label.toLowerCase()}. Available values: ${allowed.join(', ')}.`,
        );
      }
      return match;
    });
    return { dimension: filter.dimension, values };
  });

  if (plan.dateFrom && plan.dateTo && plan.dateFrom > plan.dateTo) {
    throw new UnsupportedQuestionError('The start of that date range is after its end.');
  }

  let { sort, limit } = plan;
  if (sort && !metrics.includes(sort.by) && !dimensions.includes(sort.by)) sort = null;
  if (limit !== null && dimensions.length !== 1) {
    // A row limit across two breakdowns would cut groups in half and mislead.
    if (dimensions.length === 2) warnings.push('"Top N" applies to a single breakdown, so all groups are shown.');
    limit = null;
  }

  const primary = dataset.metrics[metrics[0]!]!;
  const chartMetrics = metrics.filter((key) => dataset.metrics[key]!.format === primary.format);
  for (const companion of primary.companions ?? []) {
    if (metrics.length < 4 && !metrics.includes(companion)) metrics.push(companion);
  }

  return { plan: { ...plan, metrics, dimensions, filters, sort, limit, chartMetrics, validated: true }, warnings };
}

function assertKnown(record: Readonly<Record<string, unknown>>, key: string, kind: string, dataset: Dataset): void {
  if (!Object.hasOwn(record, key)) {
    throw new UnsupportedQuestionError(`That ${kind} is not available for ${dataset.label.toLowerCase()}.`);
  }
}

import type { ValueFormat } from '@cda/shared';

export interface Dimension {
  label: string;
  plural: string;
  /** Trusted SQL. Only ever written in this catalog, never built from input. */
  sql: string;
  format: 'text' | 'month';
  /**
   * Permitted filter values. Omitted when a dimension cannot be filtered directly
   * (months use the plan's date range; customer names are personal data).
   */
  values?: readonly string[];
  /** Words a user may use for this dimension (regex source, matched on lower case). */
  synonyms: string;
}

export interface Metric {
  label: string;
  /** Trusted aggregate SQL. */
  sql: string;
  format: ValueFormat;
  /** Additive metrics can be summed across groups and zero-filled; rates cannot. */
  additive: boolean;
  definition: string;
  synonyms: string;
  /** Supporting metrics shown beside this one so that rates have visible volumes. */
  companions?: readonly string[];
}

export interface Dataset {
  id: DatasetId;
  label: string;
  description: string;
  tables: readonly string[];
  /** Trusted FROM/JOIN clause. */
  from: string;
  dateColumn: string;
  dateLabel: string;
  metrics: Readonly<Record<string, Metric>>;
  dimensions: Readonly<Record<string, Dimension>>;
}

export const DATASET_IDS = ['applications', 'transactions', 'customers'] as const;
export type DatasetId = (typeof DATASET_IDS)[number];

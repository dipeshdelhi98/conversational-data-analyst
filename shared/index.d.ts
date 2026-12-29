/**
 * API contract shared by the server and the client.
 * Types only: nothing here exists at runtime.
 */

export type ValueFormat = 'integer' | 'currency' | 'percent' | 'days' | 'text' | 'month';

export type CellValue = string | number | null;
export type Row = Record<string, CellValue>;

export interface Column {
  key: string;
  label: string;
  format: ValueFormat;
}

export interface TableResult {
  columns: Column[];
  rows: Row[];
  /** True when more rows matched than were returned. */
  truncated: boolean;
}

export interface Kpi {
  label: string;
  value: CellValue;
  format: ValueFormat;
  hint?: string;
}

export interface ChartSeries {
  key: string;
  label: string;
  /** Stable palette slot, so an entity keeps its colour when others are filtered out. */
  colorIndex: number;
}

export interface ChartSpec {
  type: 'bar' | 'line';
  title: string;
  xKey: string;
  xFormat: ValueFormat;
  valueFormat: ValueFormat;
  series: ChartSeries[];
  data: Row[];
  /** Set when the chart shows less than the table does. */
  note?: string;
}

export interface QueryExplanation {
  dataset: string;
  tables: string[];
  interpretation: string;
  definitions: string[];
  sql: string;
  params: CellValue[];
  provider: string;
  rowCount: number;
  durationMs: number;
}

export interface ChatRequest {
  question: string;
}

export interface ChatAnswer {
  question: string;
  answer: string;
  kpis: Kpi[];
  chart: ChartSpec | null;
  table: TableResult;
  warnings: string[];
  explanation: QueryExplanation;
}

export interface DatasetInfo {
  id: string;
  label: string;
  description: string;
  metrics: string[];
  dimensions: string[];
}

export interface CatalogInfo {
  asOf: string;
  provider: string;
  datasets: DatasetInfo[];
  suggestions: string[];
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNSUPPORTED_QUESTION'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR'
  /** Raised by the client when the server cannot be reached. */
  | 'NETWORK_ERROR';

export interface ApiError {
  code: ErrorCode;
  message: string;
  suggestions?: string[];
}

export type ApiResponse<T> =
  | { success: true; data: T; requestId: string }
  | { success: false; error: ApiError; requestId: string };

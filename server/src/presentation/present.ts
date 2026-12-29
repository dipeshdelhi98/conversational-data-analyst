import type { CellValue, ChartSpec, Column, Kpi, Row } from '@cda/shared';
import { CATALOG } from '../catalog/catalog.js';
import type { Dataset, Metric } from '../catalog/types.js';
import type { ValidatedPlan } from '../query/plan.js';
import { formatValue } from './format.js';

const MAX_BARS = 12;
const MAX_SERIES = 8;

export interface Presentation {
  answer: string;
  kpis: Kpi[];
  chart: ChartSpec | null;
  columns: Column[];
  interpretation: string;
  definitions: string[];
}

interface View {
  plan: ValidatedPlan;
  dataset: Dataset;
  rows: Row[];
  truncated: boolean;
  metricKey: string;
  metric: Metric;
}

/** Answers are written from query results by templates, so every number is a database number. */
export function present(plan: ValidatedPlan, rows: Row[], truncated: boolean): Presentation {
  const dataset: Dataset = CATALOG[plan.dataset];
  const metricKey = plan.metrics[0]!;
  const metric = dataset.metrics[metricKey]!;
  const view: View = { plan, dataset, rows, truncated, metricKey, metric };
  const hasData = rows.some((row) => plan.metrics.some((key) => row[key] !== null && row[key] !== 0));

  return {
    answer: hasData ? describe(view) : `No ${dataset.label.toLowerCase()} matched${scope(view) || ' that question'}.`,
    kpis: hasData ? buildKpis(view) : [],
    chart: hasData ? buildChart(view) : null,
    columns: [
      ...plan.dimensions.map((key) => ({ key, label: dataset.dimensions[key]!.label, format: dataset.dimensions[key]!.format })),
      ...plan.metrics.map((key) => ({ key, label: dataset.metrics[key]!.label, format: dataset.metrics[key]!.format })),
    ],
    interpretation: title(view) + scope(view),
    definitions: plan.metrics.map((key) => dataset.metrics[key]!.definition),
  };
}

const toNumber = (value: CellValue | undefined): number => (typeof value === 'number' ? value : 0);
const sum = (rows: Row[], key: string): number => rows.reduce((total, row) => total + toNumber(row[key]), 0);
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

function title({ plan, dataset, metric }: View): string {
  const by = plan.dimensions.map((key) => lower(dataset.dimensions[key]!.label));
  // Two breakdowns leave room for one measure only.
  const others = plan.dimensions.length === 2 ? [] : plan.chartMetrics.slice(1);
  const measures = [metric.label, ...others.map((key) => lower(dataset.metrics[key]!.label))].join(' and ');
  return measures + (by.length > 0 ? ` by ${by.join(' and ')}` : '');
}

/** The filters and period in words, e.g. " for Retail, from 1 Jan 2026 to 31 Mar 2026". */
function scope({ plan, dataset }: View): string {
  const day = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const values = plan.filters.map(({ dimension, values: chosen }) => {
    // "High" or "Mobile App" alone is unclear; "SME" or "Andheri" is not.
    const needsLabel = ['risk_rating', 'channel', 'status', 'region'].includes(dimension);
    return (needsLabel ? `${lower(dataset.dimensions[dimension]!.label)} ` : '') + chosen.join(' and ');
  });
  const text = values.length > 0 ? ` for ${values.join(', ')}` : '';
  if (plan.dateFrom && plan.dateTo) return `${text} from ${day(plan.dateFrom)} to ${day(plan.dateTo)}`;
  if (plan.dateFrom) return `${text} from ${day(plan.dateFrom)}`;
  if (plan.dateTo) return `${text} up to ${day(plan.dateTo)}`;
  return text;
}

function describe(view: View): string {
  const { plan, dataset, rows, truncated, metricKey, metric } = view;
  const show = (row: Row | undefined) => formatValue(row?.[metricKey], metric.format);
  const name = lower(metric.label);
  const where = scope(view);
  const [first, second] = plan.dimensions;

  if (!first) {
    const extras = plan.metrics.slice(1).map((key) => `${lower(dataset.metrics[key]!.label)}: ${formatValue(rows[0]?.[key], dataset.metrics[key]!.format)}`);
    return `${metric.label}${where}: ${show(rows[0])}${extras.length > 0 ? ` (${extras.join(', ')})` : ''}.`;
  }

  if (!second && first === 'month') {
    const known = rows.filter((row) => row[metricKey] !== null);
    const peak = known.reduce((best, row) => (toNumber(row[metricKey]) > toNumber(best[metricKey]) ? row : best));
    const span = `${formatValue(rows[0]?.['month'], 'month')} to ${formatValue(rows.at(-1)?.['month'], 'month')}`;
    const lead = metric.additive
      ? `${metric.label}${where} came to ${formatValue(sum(rows, metricKey), metric.format)} in total`
      : `${metric.label}${where} was ${show(known.at(-1))} in the latest month`;
    return `${lead}${plan.dateFrom && plan.dateTo ? '' : `, over ${span}`}. The highest month was ${formatValue(peak['month'], 'month')} at ${show(peak)}.`;
  }

  if (!second) {
    const [a, b, c] = rows;
    const label = (row: Row | undefined) => String(row?.[first]);
    const ascending = plan.sort?.by === metricKey && plan.sort.direction === 'asc';
    const direction = metric.format === 'integer' ? (ascending ? 'fewest' : 'most') : ascending ? 'lowest' : 'highest';
    if (rows.length === 1) return `${label(a)}: ${name} of ${show(a)}${where}.`;
    if (rows.length === 2) {
      return `${label(a)} has the ${direction} ${name} at ${show(a)}, against ${show(b)} for ${label(b)}${periodOnly(view)}.`;
    }
    const lead = `${label(a)} has the ${direction} ${name}${where} at ${show(a)}, followed by ${label(b)} (${show(b)}) and ${label(c)} (${show(c)}).`;
    return plan.limit !== null && metric.additive
      ? `${lead} These ${rows.length} ${dataset.dimensions[first]!.plural} total ${formatValue(sum(rows, metricKey), metric.format)}.`
      : lead;
  }

  const seriesKey = first === 'month' ? second : second === 'month' ? first : second;
  const plural = dataset.dimensions[seriesKey]!.plural;
  if (!metric.additive || truncated) {
    const best = rows.reduce((top, row) => (toNumber(row[metricKey]) > toNumber(top[metricKey]) ? row : top));
    const at = plan.dimensions.map((key) => formatValue(best[key], dataset.dimensions[key]!.format)).join(', ');
    return `${title(view)}${where}. The highest single figure is ${show(best)} (${at}).`;
  }
  const totals = totalsBy(rows, seriesKey, metricKey);
  const listed = totals.slice(0, 3).map(([value, total]) => `${value} ${formatValue(total, metric.format)}`);
  const rest = totals.length > 3 ? `, across ${totals.length} ${plural}` : '';
  return `${metric.label}${where} came to ${formatValue(sum(rows, metricKey), metric.format)} in total: ${listed.join(', ')}${rest}.`;
}

/** Two-way comparisons already name both values, so only the period is repeated. */
const periodOnly = (view: View): string => scope({ ...view, plan: { ...view.plan, filters: [] } });

function totalsBy(rows: Row[], key: string, metricKey: string): [string, number][] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(String(row[key]), (totals.get(String(row[key])) ?? 0) + toNumber(row[metricKey]));
  return [...totals].sort((a, b) => b[1] - a[1]);
}

function buildKpis(view: View): Kpi[] {
  const { plan, dataset, rows, metricKey, metric } = view;
  const [first, second] = plan.dimensions;
  if (!first) {
    return plan.metrics.map((key) => ({ label: dataset.metrics[key]!.label, value: rows[0]?.[key] ?? null, format: dataset.metrics[key]!.format }));
  }
  if (second) return [];
  if (first === 'month') {
    if (!metric.additive || rows.length < 2) return [];
    const total = sum(rows, metricKey);
    const months = fillMonths(rows, plan, metric.additive).length;
    const peak = rows.reduce((best, row) => (toNumber(row[metricKey]) > toNumber(best[metricKey]) ? row : best));
    return [
      { label: `Total ${lower(metric.label)}`, value: total, format: metric.format },
      { label: 'Monthly average', value: total / months, format: metric.format },
      { label: 'Highest month', value: peak[metricKey] ?? null, format: metric.format, hint: formatValue(peak['month'], 'month') },
    ];
  }
  if (rows.length > 4) return [];
  return rows.map((row) => ({ label: String(row[first]), value: row[metricKey] ?? null, format: metric.format, hint: metric.label }));
}

function buildChart(view: View): ChartSpec | null {
  const { plan, dataset, rows, metricKey, metric } = view;
  const [first, second] = plan.dimensions;
  if (!first || rows.length < 2) return null;

  const base = { title: title(view), valueFormat: metric.format };
  const measures = plan.chartMetrics.map((key, index) => ({ key, label: dataset.metrics[key]!.label, colorIndex: index }));
  const pickMeasures = (row: Row) => Object.fromEntries(plan.chartMetrics.map((key) => [key, row[key] ?? null]));
  if (!second) {
    if (first === 'month') {
      const data = fillMonths(rows, plan, metric.additive).map((row) => ({ x: row['month'] ?? null, ...pickMeasures(row) }));
      return { ...base, type: 'line', xKey: 'x', xFormat: 'month', series: measures, data };
    }
    const data = rows.slice(0, MAX_BARS).map((row) => ({ x: row[first] ?? null, ...pickMeasures(row) }));
    const note = rows.length > MAX_BARS ? { note: `Chart shows the first ${MAX_BARS} of ${rows.length}. The table has the rest.` } : {};
    return { ...base, type: 'bar', xKey: 'x', xFormat: 'text', series: measures, data, ...note };
  }

  // Two breakdowns: time (or the longer list) runs along the axis, the other becomes the series.
  const distinct = (key: string) => new Set(rows.map((row) => row[key])).size;
  const xDimension = plan.dimensions.includes('month') ? 'month' : distinct(first) >= distinct(second) ? first : second;
  const seriesDimension = xDimension === first ? second : first;

  const ranked = totalsBy(rows, seriesDimension, metricKey).map(([value]) => value);
  const known = dataset.dimensions[seriesDimension]!.values ?? [];
  const stable = known.length > 0 && known.length <= MAX_SERIES;
  const shown = stable ? known.filter((value) => ranked.includes(value)) : ranked.slice(0, MAX_SERIES);
  const series = shown.map((value, index) => ({ key: `s${index}`, label: value, colorIndex: stable ? known.indexOf(value) : index }));

  const keyByValue = new Map(series.map((entry) => [entry.label, entry.key]));
  const byX = new Map<string, Row>();
  for (const row of rows) {
    const x = String(row[xDimension]);
    const target = byX.get(x) ?? { x };
    const key = keyByValue.get(String(row[seriesDimension]));
    if (key) target[key] = row[metricKey] ?? null;
    byX.set(x, target);
  }
  const isTime = xDimension === 'month';
  const xValues = isTime ? monthsBetween([...byX.keys()], plan) : [...byX.keys()].slice(0, MAX_BARS);
  const empty = metric.additive ? 0 : null;
  const data = xValues.map((x) => {
    const row = byX.get(x) ?? {};
    return { x, ...Object.fromEntries(series.map(({ key }) => [key, row[key] ?? empty])) };
  });

  const notes: string[] = [];
  if (ranked.length > shown.length) notes.push(`the top ${shown.length} of ${ranked.length} ${dataset.dimensions[seriesDimension]!.plural}`);
  if (!isTime && byX.size > MAX_BARS) notes.push(`the first ${MAX_BARS} of ${byX.size} ${dataset.dimensions[xDimension]!.plural}`);
  return {
    ...base,
    type: isTime ? 'line' : 'bar',
    xKey: 'x',
    xFormat: isTime ? 'month' : 'text',
    series,
    data,
    ...(notes.length > 0 ? { note: `Chart shows ${notes.join(' and ')}. The table has the rest.` } : {}),
  };
}

/** A month with no activity is a real zero for counts and unknown for rates. */
function fillMonths(rows: Row[], plan: ValidatedPlan, additive: boolean): Row[] {
  const byMonth = new Map(rows.map((row) => [String(row['month']), row]));
  const blank = Object.fromEntries(plan.metrics.map((key) => [key, additive ? 0 : null]));
  return monthsBetween([...byMonth.keys()], plan).map((month) => byMonth.get(month) ?? { ...blank, month });
}

function monthsBetween(present: string[], plan: ValidatedPlan): string[] {
  const sorted = [...present].sort();
  // Truncated or filtered results never extend beyond the months that were returned.
  const [start, end] = [sorted[0], sorted.at(-1)];
  if (!start || !end || !plan.dimensions.includes('month')) return sorted;
  const result: string[] = [];
  const cursor = new Date(`${start}-01T00:00:00Z`);
  for (let month = start; month <= end; month = cursor.toISOString().slice(0, 7)) {
    result.push(month);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return result;
}

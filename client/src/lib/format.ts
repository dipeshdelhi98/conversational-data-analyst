import type { CellValue, ValueFormat } from '@cda/shared';

const number = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-IN', options);
const FULL = {
  integer: number({ maximumFractionDigits: 0 }),
  currency: number({ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }),
  percent: number({ style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  days: number({ minimumFractionDigits: 1, maximumFractionDigits: 1 }),
};
const COMPACT = {
  ...FULL,
  currency: number({ style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 2 }),
  percent: number({ style: 'percent', maximumFractionDigits: 1 }),
};
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** "full" suits tables, "compact" suits charts and KPI cards. */
export function formatValue(value: CellValue | undefined, format: ValueFormat, style: 'full' | 'compact' = 'full'): string {
  if (value === null || value === undefined) return '–';
  if (format === 'month') return monthName.format(new Date(`${value}-01T00:00:00Z`));
  if (typeof value === 'string' || format === 'text') return String(value);
  const text = (style === 'full' ? FULL : COMPACT)[format].format(value);
  return format === 'days' ? `${text} days` : text;
}

import type { CellValue, ValueFormat } from '@cda/shared';

const integer = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 2 });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Formats a value for use inside a sentence. */
export function formatValue(value: CellValue | undefined, format: ValueFormat): string {
  if (value === null || value === undefined) return 'n/a';
  if (format === 'month') return monthName.format(new Date(`${value}-01T00:00:00Z`));
  if (typeof value === 'string') return value;
  switch (format) {
    case 'currency':
      return rupees.format(value);
    case 'percent':
      return `${decimal.format(value * 100)}%`;
    case 'days':
      return `${decimal.format(value)} days`;
    default:
      return integer.format(value);
  }
}

import type { TableResult } from '@cda/shared';

/**
 * Tab-separated text pastes into spreadsheets as cells. Values stay raw so they remain
 * numbers. Text that a spreadsheet would run as a formula is prefixed with a quote.
 */
export function toTabSeparated({ columns, rows }: TableResult): string {
  const text = (value: string) => {
    const flat = value.replace(/[\t\r\n]+/g, ' ');
    return /^[=+\-@]/.test(flat) ? `'${flat}` : flat;
  };
  const lines = rows.map((row) =>
    columns.map(({ key }) => (typeof row[key] === 'number' ? String(row[key]) : text(row[key] ?? ''))).join('\t'),
  );
  return [columns.map((column) => text(column.label)).join('\t'), ...lines].join('\n');
}

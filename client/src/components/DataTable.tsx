import { useState } from 'react';
import type { TableResult, ValueFormat } from '@cda/shared';
import { formatValue } from '../lib/format';
import { toTabSeparated } from '../lib/tableText';
import { CopyButton, copyText } from './CopyButton';

const PREVIEW_ROWS = 6;
const isNumeric = (format: ValueFormat) => format !== 'text' && format !== 'month';

export function DataTable({ table }: { table: TableResult }) {
  const [expanded, setExpanded] = useState(false);
  const { columns, rows } = table;
  if (rows.length === 0) return null;
  const visible = expanded ? rows : rows.slice(0, PREVIEW_ROWS);

  return (
    <section className="panel" aria-label="Data table">
      <header className="panel-header">
        <h3>Data</h3>
        <CopyButton label="Copy data" onCopy={() => copyText(toTabSeparated(table))} />
      </header>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={isNumeric(column.format) ? 'numeric' : undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column.key} className={isNumeric(column.format) ? 'numeric' : undefined}>
                    {formatValue(row[column.key], column.format)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > PREVIEW_ROWS && (
        <button type="button" className="link-button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          {expanded ? 'Show fewer rows' : `Show all ${rows.length} rows`}
        </button>
      )}
    </section>
  );
}

import type { ChatAnswer } from '@cda/shared';
import { ChartView } from './ChartView';
import { CopyButton, copyText } from './CopyButton';
import { DataTable } from './DataTable';
import { KpiCards } from './KpiCards';

export function AnswerCard({ result }: { result: ChatAnswer }) {
  const { answer, kpis, chart, table, warnings, explanation } = result;
  return (
    <div className="answer">
      <div className="answer-text">
        <p>{answer}</p>
        <CopyButton label="Copy answer" onCopy={() => copyText(answer)} />
      </div>
      {warnings.length > 0 && (
        <ul className="warnings" aria-label="Notes about this answer">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      <KpiCards kpis={kpis} />
      {chart && <ChartView spec={chart} />}
      <DataTable table={table} />
      <details className="explanation">
        <summary>How I got this</summary>
        <p>
          <strong>Read as:</strong> {explanation.interpretation}
        </p>
        <p>
          <strong>Source:</strong> {explanation.dataset} ({explanation.tables.join(', ')})
        </p>
        <ul>
          {explanation.definitions.map((definition) => (
            <li key={definition}>{definition}</li>
          ))}
        </ul>
        <pre>
          <code>{explanation.sql}</code>
        </pre>
        <p className="note">
          Parameters: {explanation.params.join(', ')} · {explanation.rowCount} rows in {explanation.durationMs} ms · {explanation.provider}
        </p>
      </details>
    </div>
  );
}

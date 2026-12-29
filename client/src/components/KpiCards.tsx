import type { Kpi } from '@cda/shared';
import { formatValue } from '../lib/format';

export function KpiCards({ kpis }: { kpis: Kpi[] }) {
  if (kpis.length === 0) return null;
  return (
    <dl className="kpis">
      {kpis.map((kpi) => (
        <div className="kpi" key={kpi.label}>
          <dt>{kpi.label}</dt>
          <dd>{formatValue(kpi.value, kpi.format, 'compact')}</dd>
          {kpi.hint && <dd className="kpi-hint">{kpi.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

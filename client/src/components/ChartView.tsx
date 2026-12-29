import { useRef } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CellValue, ChartSpec } from '@cda/shared';
import { renderChartPng } from '../lib/chartImage';
import { formatValue } from '../lib/format';
import { CopyButton } from './CopyButton';

const color = (index: number) => `var(--series-${index + 1})`;
const axisTick = { fill: 'var(--text-muted)', fontSize: 12 };

/** Keeps a trailing "(C01303)" when shortening, since the code tells namesakes apart. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const code = / \([^)]+\)$/.exec(text)?.[0] ?? '';
  return `${text.slice(0, max - 1 - code.length).trimEnd()}…${code}`;
}

export function ChartView({ spec }: { spec: ChartSpec }) {
  const container = useRef<HTMLDivElement>(null);

  const copyImage = async () => {
    if (!container.current) throw new Error('Chart is not ready');
    const image = renderChartPng(container.current, spec);
    try {
      // The promise goes in directly so that Safari keeps the click's permission.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
      return 'Copied';
    } catch {
      const url = URL.createObjectURL(await image);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'chart.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'Downloaded instead';
    }
  };

  return (
    <section className="panel" aria-label={`Chart: ${spec.title}`}>
      <header className="panel-header">
        <h3>{spec.title}</h3>
        <CopyButton label="Copy chart" onCopy={copyImage} />
      </header>
      {spec.series.length > 1 && (
        <ul className="legend">
          {spec.series.map((series) => (
            <li key={series.key}>
              <span className="swatch" style={{ background: color(series.colorIndex) }} />
              {series.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={container} className="chart">
        {spec.type === 'line' ? <TimeLines spec={spec} /> : spec.series.length === 1 ? <RankedBars spec={spec} /> : <GroupedBars spec={spec} />}
      </div>
      {spec.note && <p className="note">{spec.note}</p>}
    </section>
  );
}

const valueLabel = (spec: ChartSpec) => (value: unknown) => formatValue(value as CellValue, spec.valueFormat, 'compact');

function tooltip(spec: ChartSpec, cursor: object) {
  return (
    <Tooltip
      cursor={cursor}
      isAnimationActive={false}
      contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 13 }}
      labelStyle={{ color: 'var(--text)', fontWeight: 600 }}
      itemStyle={{ color: 'var(--text)' }}
      labelFormatter={(label) => formatValue(label as CellValue, spec.xFormat)}
      formatter={valueLabel(spec)}
    />
  );
}

function TimeLines({ spec }: { spec: ChartSpec }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={spec.data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey={spec.xKey} tickFormatter={(value: string) => formatValue(value, spec.xFormat)} tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} minTickGap={24} />
        <YAxis tickFormatter={valueLabel(spec)} tick={axisTick} tickLine={false} axisLine={false} width={64} />
        {tooltip(spec, { stroke: 'var(--border)' })}
        {spec.series.map((series) => (
          <Line key={series.key} dataKey={series.key} name={series.label} stroke={color(series.colorIndex)} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" dot={spec.data.length <= 3 ? { r: 4, fill: color(series.colorIndex) } : false} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function RankedBars({ spec }: { spec: ChartSpec }) {
  const [series] = spec.series;
  if (!series) return null;
  const longest = Math.max(...spec.data.map((row) => String(row[spec.xKey]).length));
  return (
    <ResponsiveContainer width="100%" height={spec.data.length * 34 + 16}>
      <BarChart data={spec.data} layout="vertical" margin={{ top: 4, right: 72, bottom: 4, left: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey={spec.xKey} tick={axisTick} tickFormatter={(value: string) => shorten(value, 24)} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} width={Math.min(longest, 24) * 6.6 + 14} interval={0} />
        {tooltip(spec, { fill: 'var(--hover)' })}
        <Bar dataKey={series.key} name={series.label} fill={color(series.colorIndex)} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
          <LabelList dataKey={series.key} position="right" formatter={valueLabel(spec)} fill="var(--text)" fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function GroupedBars({ spec }: { spec: ChartSpec }) {
  return (
    <ResponsiveContainer width="100%" height={320}>
      <BarChart data={spec.data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey={spec.xKey} tick={axisTick} tickFormatter={(value: string) => shorten(value, 14)} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} interval={0} angle={spec.data.length > 5 ? -30 : 0} textAnchor={spec.data.length > 5 ? 'end' : 'middle'} height={spec.data.length > 5 ? 70 : 30} />
        <YAxis tickFormatter={valueLabel(spec)} tick={axisTick} tickLine={false} axisLine={false} width={64} />
        {tooltip(spec, { fill: 'var(--hover)' })}
        {spec.series.map((series) => (
          <Bar key={series.key} dataKey={series.key} name={series.label} fill={color(series.colorIndex)} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

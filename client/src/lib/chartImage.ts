import type { ChartSpec } from '@cda/shared';

const SCALE = 2;
const PADDING = 20;
const HEADER = 34;
const LEGEND_ROW = 24;
const STYLE_PROPERTIES = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill-opacity', 'opacity', 'font-size', 'font-family', 'font-weight', 'text-anchor'];

/** Renders the chart with its title and legend, using the theme currently on screen. */
export async function renderChartPng(container: HTMLElement, spec: ChartSpec): Promise<Blob> {
  const svg = container.querySelector<SVGSVGElement>('svg.recharts-surface');
  if (!svg) throw new Error('Chart is not ready');
  const { width, height } = svg.getBoundingClientRect();
  const theme = getComputedStyle(container);
  const token = (name: string) => theme.getPropertyValue(name).trim();

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');

  const legendFont = `13px ${theme.fontFamily}`;
  context.font = legendFont;
  const legend = layoutLegend(spec, width, (text) => context.measureText(text).width);
  const chartTop = PADDING + HEADER + legend.height;
  canvas.width = (width + PADDING * 2) * SCALE;
  canvas.height = (chartTop + height + PADDING) * SCALE;
  context.scale(SCALE, SCALE);
  context.fillStyle = token('--surface');
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.fillStyle = token('--text');
  context.font = `600 16px ${theme.fontFamily}`;
  context.fillText(spec.title, PADDING, PADDING + 14);
  context.font = legendFont;
  for (const item of legend.items) {
    const y = PADDING + HEADER + item.y;
    context.fillStyle = token(`--series-${item.colorIndex + 1}`);
    context.fillRect(PADDING + item.x, y, 10, 10);
    context.fillStyle = token('--text-muted');
    context.fillText(item.label, PADDING + item.x + 16, y + 10);
  }
  context.drawImage(await loadSvg(svg, width, height), PADDING, chartTop, width, height);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png'),
  );
}

function layoutLegend(spec: ChartSpec, width: number, measure: (text: string) => number) {
  if (spec.series.length < 2) return { items: [], height: 0 };
  let x = 0;
  let y = 0;
  const items = spec.series.map(({ label, colorIndex }) => {
    const itemWidth = measure(label) + 36;
    if (x > 0 && x + itemWidth > width) {
      x = 0;
      y += LEGEND_ROW;
    }
    const item = { label, colorIndex, x, y };
    x += itemWidth;
    return item;
  });
  return { items, height: y + LEGEND_ROW };
}

/** A detached SVG loses the page's CSS, so the computed styles are copied onto each node. */
async function loadSvg(svg: SVGSVGElement, width: number, height: number): Promise<HTMLImageElement> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const originals = svg.querySelectorAll<SVGElement>('*');
  clone.querySelectorAll<SVGElement>('*').forEach((node, index) => {
    const original = originals[index];
    if (!original) return;
    const computed = getComputedStyle(original);
    for (const property of STYLE_PROPERTIES) node.style.setProperty(property, computed.getPropertyValue(property));
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  await image.decode();
  return image;
}

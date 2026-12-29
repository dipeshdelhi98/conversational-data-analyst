export interface DateRange {
  from: string | null;
  to: string | null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const YEAR = '20\\d{2}';
const DATED = `${YEAR}-\\d{2}-\\d{2}|${YEAR}-\\d{2}|${MONTH},? ${YEAR}|q[1-4],? ${YEAR}|${YEAR},? q[1-4]|${YEAR}`;
const PERIOD = `(${DATED}|${MONTH}|q[1-4])`;

const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

const shiftDays = (date: string, days: number) => {
  const [y, m, d] = parts(date);
  return iso(y, m, d + days);
};

/** [year, zero-based month, day] */
function parts(date: string): [number, number, number] {
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))];
}

const months = (year: number, first: number, count: number) => ({
  from: iso(year, first, 1),
  to: iso(year, first + count, 0),
});

/** Resolves "march 2026", "q2", "2025", "2026-03-14"… to its first and last day. */
function resolvePeriod(text: string, asOf: string): { from: string; to: string } {
  const [asOfYear, asOfMonth] = parts(asOf);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { from: text, to: text };
  const yearMonth = /^(\d{4})-(\d{2})$/.exec(text);
  if (yearMonth) return months(Number(yearMonth[1]), Number(yearMonth[2]) - 1, 1);

  const explicitYear = /20\d{2}/.exec(text)?.[0];
  const quarter = /q([1-4])/.exec(text)?.[1];
  if (quarter) {
    const first = (Number(quarter) - 1) * 3;
    return months(explicitYear ? Number(explicitYear) : first > asOfMonth ? asOfYear - 1 : asOfYear, first, 3);
  }
  const month = MONTHS.indexOf(text.slice(0, 3));
  if (month >= 0) {
    // Without a year, use the most recent such month.
    return months(explicitYear ? Number(explicitYear) : month > asOfMonth ? asOfYear - 1 : asOfYear, month, 1);
  }
  return months(Number(explicitYear), 0, 12);
}

function rolling(count: number, unit: string, asOf: string): DateRange {
  const [year, month] = parts(asOf);
  switch (unit) {
    case 'day':
      return { from: shiftDays(asOf, 1 - count), to: asOf };
    case 'week':
      return { from: shiftDays(asOf, 1 - count * 7), to: asOf };
    // Month-based windows include the current month, so they stay whole on a chart.
    case 'month':
      return { from: iso(year, month - count + 1, 1), to: asOf };
    case 'quarter':
      return { from: iso(year, month - (month % 3) - (count - 1) * 3, 1), to: asOf };
    default:
      return { from: iso(year, month - count * 12 + 1, 1), to: asOf };
  }
}

function calendar(which: string, unit: string, asOf: string): DateRange {
  const [year, month] = parts(asOf);
  const back = which === 'this' || which === 'current' ? 0 : 1;
  const range =
    unit === 'month'
      ? months(year, month - back, 1)
      : unit === 'quarter'
        ? months(year, month - (month % 3) - back * 3, 3)
        : months(year - back, 0, 12);
  return back === 0 ? { from: range.from, to: asOf } : range;
}

/** Finds a date expression and returns the question without it. */
export function extractDateRange(text: string, asOf: string): { range: DateRange; rest: string } {
  const none: DateRange = { from: null, to: null };
  const attempt = (pattern: string, resolve: (match: RegExpExecArray) => DateRange) => {
    const match = new RegExp(`\\b${pattern}(?![\\w-])`).exec(text);
    if (!match) return null;
    const rest = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
    return { range: resolve(match), rest };
  };
  const period = (value: string | undefined) => resolvePeriod(value ?? '', asOf);

  return (
    attempt(`(?:between|from) ${PERIOD} (?:and|to|until|till|through) ${PERIOD}`, (m) => {
      const to = period(m[2]).to;
      let from = period(m[1]).from;
      // "from March to June 2026": the start takes the end's year.
      if (!/20\d{2}/.test(m[1] ?? '')) from = period(`${m[1]} ${to.slice(0, 4)}`).from;
      return { from, to };
    }) ??
    attempt(`(?:since|from|starting) ${PERIOD}`, (m) => ({ from: period(m[1]).from, to: null })) ??
    attempt(`after ${PERIOD}`, (m) => ({ from: shiftDays(period(m[1]).to, 1), to: null })) ??
    attempt(`before ${PERIOD}`, (m) => ({ from: null, to: shiftDays(period(m[1]).from, -1) })) ??
    attempt(`(?:until|till|up to) ${PERIOD}`, (m) => ({ from: null, to: period(m[1]).to })) ??
    attempt('(?:last|past|previous) (\\d{1,3}) (day|week|month|quarter|year)s?', (m) =>
      rolling(Math.max(1, Number(m[1])), m[2] ?? 'month', asOf)) ??
    attempt('(this|current|last|previous) (month|quarter|year)', (m) => calendar(m[1] ?? '', m[2] ?? '', asOf)) ??
    attempt('(?:year to date|ytd)', () => calendar('this', 'year', asOf)) ??
    attempt(`(${DATED}) (?:and|vs|versus|to) (${DATED})`, (m) => {
      const [a, b] = [period(m[1]), period(m[2])];
      return { from: a.from < b.from ? a.from : b.from, to: a.to > b.to ? a.to : b.to };
    }) ??
    attempt(`(?:(?:in|for|during|of) )?(${DATED}|q[1-4])`, (m) => period(m[1])) ??
    // A bare month needs a preposition, so the verb "may" is not read as a date.
    attempt(`(?:in|for|during) (${MONTH})`, (m) => period(m[1])) ?? { range: none, rest: text }
  );
}

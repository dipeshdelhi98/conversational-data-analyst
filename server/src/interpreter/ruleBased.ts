import { CATALOG, SUGGESTED_QUESTIONS } from '../catalog/catalog.js';
import type { Dataset, DatasetId } from '../catalog/types.js';
import { UnsupportedQuestionError } from '../errors.js';
import { MAX_ROWS, type QueryPlan } from '../query/plan.js';
import { extractDateRange } from './dates.js';
import type { Interpretation, InterpretationContext, QuestionInterpreter } from './types.js';

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const RANK_HIGH = 'top|highest|largest|biggest|best|most|greatest|leading|main|worst';
const RANK_LOW = 'bottom|lowest|smallest|least|fewest';

const VALUE_ALIASES: Readonly<Record<string, string>> = {
  SME: 'smes?|small business(?:es)?',
  Retail: 'retail|individuals?',
  Corporate: 'corporates?',
  'New Delhi': '(?:new )?delhi',
  Bengaluru: 'bengaluru|bangalore',
  Mumbai: 'mumbai|bombay',
  Website: 'website|web|online',
};

const WRITE_REQUEST =
  /^(?:please |can you |could you )*(?:delete|drop|update|insert|alter|truncate|create|remove|modify|erase)\b|\b(?:drop table|delete from|insert into|union select)\b/;

const STOP_WORDS = new Set(
  (
    'a all am an and any are as at be been by can compare comparison could count customer customers did display do does ' +
    'each for from get give had has have how i in is it list many me much my number numbers of on or our per please ' +
    'rate show split breakdown broken down tell than that the their them there these this to total totals us using value ' +
    'values versus volume volumes vs was we were what whats when which who whose will with you across between against ' +
    'highest lowest more less overall chart graph table plot see want need like about during application applications ' +
    'bank banking data transaction transactions amount made make come came currently now where s'
  ).split(' '),
);

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The question text, with each recognised phrase blanked out as it is understood. */
class Remaining {
  constructor(private text: string) {}

  take(pattern: string): boolean {
    const next = this.text.replace(new RegExp(`(?<![\\w-])(?:${pattern})(?![\\w-])`, 'g'), ' | ');
    const found = next !== this.text;
    this.text = next;
    return found;
  }

  words(): string[] {
    return this.text.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !STOP_WORDS.has(word));
  }
}

/**
 * The mocked AI: an offline interpreter whose vocabulary comes from the catalog.
 * Anything it does not understand is reported to the user instead of being dropped silently.
 */
export class RuleBasedInterpreter implements QuestionInterpreter {
  readonly name = 'Built-in interpreter (mock AI)';

  // Async to satisfy the interface; failures surface as rejected promises.
  async interpret(question: string, { asOf }: InterpretationContext): Promise<Interpretation> {
    const normalised = question.toLowerCase().replace(/['’]s\b/g, '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (WRITE_REQUEST.test(normalised)) {
      throw new UnsupportedQuestionError('I can only read data. I cannot change or delete it.', SUGGESTED_QUESTIONS);
    }

    const warnings: string[] = [];
    const { range, rest } = extractDateRange(normalised, asOf);
    const remaining = new Remaining(rest);
    const ranking = extractRanking(rest, remaining);
    const ranksCustomers = new RegExp(`\\b(?:${RANK_HIGH}|${RANK_LOW}|which|by|per|each)(?: [\\w-]+){0,2} (?:customer|client)s?\\b(?! (?:segment|type))`).test(rest);

    const { dataset, assumption } = detectDataset(rest, ranksCustomers);
    if (assumption) warnings.push(assumption);

    let metrics = Object.entries(dataset.metrics)
      .filter(([, metric]) => remaining.take(metric.synonyms))
      .map(([key]) => key);
    // "rejection rate of applications" is about the rate, not also the count.
    if (metrics.length > 1) metrics = metrics.filter((key) => key !== 'application_count' && key !== 'transaction_value');
    if (metrics.length === 0) metrics = [dataset.id === 'transactions' ? 'transaction_value' : 'application_count'];

    const filters = extractFilters(dataset, remaining);
    let dimensions = Object.entries(dataset.dimensions)
      .filter(([key, dimension]) => remaining.take(dimension.synonyms) && (key !== 'customer' || ranksCustomers))
      .map(([key]) => key);
    if (ranksCustomers && dataset.dimensions['customer'] && !dimensions.includes('customer')) dimensions.push('customer');
    // Naming two or more values ("retail and SME") is a request to compare them.
    for (const { dimension, values } of filters) {
      if (values.length > 1 && !dimensions.includes(dimension)) dimensions.push(dimension);
    }
    if (dimensions.length > 2) {
      const dropped = dimensions.slice(2).map((key) => dataset.dimensions[key]!.label.toLowerCase());
      warnings.push(`I can break results down two ways at once, so I left out: ${dropped.join(', ')}.`);
      dimensions = dimensions.slice(0, 2);
    }
    if (dimensions.includes('rejection_reason')) metrics = ['rejected_count'];

    const ignored = [...new Set(remaining.words())];
    if (ignored.length > 0) {
      warnings.push(`I did not understand these words and ignored them: ${ignored.slice(0, 8).join(', ')}.`);
    }

    const plan: QueryPlan = {
      dataset: dataset.id,
      metrics: metrics.slice(0, 4),
      dimensions,
      filters,
      dateFrom: range.from,
      dateTo: range.to,
      sort: ranking.direction ? { by: metrics[0]!, direction: ranking.direction } : null,
      limit: ranking.limit,
    };
    return { plan, warnings, provider: this.name };
  }
}

function extractRanking(text: string, remaining: Remaining): { direction: 'asc' | 'desc' | null; limit: number | null } {
  const number = `\\d{1,4}|${NUMBER_WORDS.join('|')}`;
  const counted = new RegExp(`\\b(?:${RANK_HIGH}|${RANK_LOW}) (${number})\\b`).exec(text)?.[1];
  const parsed = counted === undefined ? null : NUMBER_WORDS.includes(counted) ? NUMBER_WORDS.indexOf(counted) : Number(counted);
  const low = new RegExp(`\\b(?:${RANK_LOW})\\b`).test(text);
  const high = new RegExp(`\\b(?:${RANK_HIGH})\\b`).test(text);
  remaining.take(`(?:${RANK_HIGH}|${RANK_LOW})(?: (?:${number}))?`);
  return {
    direction: low ? 'asc' : high ? 'desc' : null,
    limit: parsed === null ? null : Math.min(Math.max(parsed, 1), MAX_ROWS),
  };
}

function detectDataset(text: string, ranksCustomers: boolean): { dataset: Dataset; assumption?: string } {
  const mentions = (pattern: string) => new RegExp(`\\b(?:${pattern})\\b`).test(text);
  const mentionsMetric = (id: DatasetId) => Object.values(CATALOG[id].metrics).some((metric) => mentions(metric.synonyms));
  const mentionsValue = (id: DatasetId, dimension: string) =>
    (CATALOG[id].dimensions[dimension]?.values ?? []).some((value) => mentions(valuePattern(value)));

  const applications = mentionsMetric('applications') || mentionsValue('applications', 'product');
  const transactions = mentionsMetric('transactions') || mentionsValue('transactions', 'type');
  if (applications && transactions) {
    throw new UnsupportedQuestionError(
      'That question spans onboarding applications and transactions. Please ask about one at a time.',
      SUGGESTED_QUESTIONS,
    );
  }
  if (applications) return { dataset: CATALOG.applications };
  if (transactions) return { dataset: CATALOG.transactions };
  if (mentionsMetric('customers') || mentions('clients?')) {
    if (ranksCustomers && mentions(`${RANK_HIGH}|${RANK_LOW}`)) {
      return { dataset: CATALOG.transactions, assumption: 'I ranked customers by transaction value.' };
    }
    return { dataset: CATALOG.customers };
  }
  throw new UnsupportedQuestionError(
    'I can answer questions about onboarding applications, banking transactions, customers and branches.',
    SUGGESTED_QUESTIONS,
  );
}

function valuePattern(value: string): string {
  return VALUE_ALIASES[value] ?? `${escapeRegex(value.toLowerCase())}s?`;
}

function extractFilters(dataset: Dataset, remaining: Remaining): QueryPlan['filters'] {
  const filters: QueryPlan['filters'] = [];
  for (const [key, dimension] of Object.entries(dataset.dimensions)) {
    // "Andheri branch" and "SME customers" name a value, not a breakdown.
    const noun = key === 'segment' ? `${dimension.synonyms}|customers?|clients?` : dimension.synonyms;
    const values = (dimension.values ?? []).filter((value) => remaining.take(`${valuePattern(value)}(?: (?:${noun}))?`));
    if (values.length > 0) filters.push({ dimension: key, values });
  }
  return filters;
}

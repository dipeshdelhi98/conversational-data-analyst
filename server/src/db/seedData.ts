import type { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.js';

/** Fixed window: the data, the demo and the tests are identical on every run. */
export const DATA_FROM = '2025-01-01';
export const DATA_AS_OF = '2026-12-31';

type Segment = 'Retail' | 'SME' | 'Corporate';

const DAY_MS = 86_400_000;
const LEGACY_CUSTOMERS = 200;
const APPLICATIONS = 2400;
const TRANSACTIONS = 12_000;

/** rejectBias makes branch-level questions return a meaningful spread. */
const BRANCHES = [
  { name: 'Andheri', city: 'Mumbai', region: 'West', weight: 14, rejectBias: 0.0 },
  { name: 'Bandra Kurla', city: 'Mumbai', region: 'West', weight: 13, rejectBias: -0.05 },
  { name: 'Koregaon Park', city: 'Pune', region: 'West', weight: 9, rejectBias: 0.03 },
  { name: 'Connaught Place', city: 'New Delhi', region: 'North', weight: 13, rejectBias: 0.06 },
  { name: 'Gomti Nagar', city: 'Lucknow', region: 'North', weight: 7, rejectBias: 0.17 },
  { name: 'Indiranagar', city: 'Bengaluru', region: 'South', weight: 14, rejectBias: -0.07 },
  { name: 'T Nagar', city: 'Chennai', region: 'South', weight: 9, rejectBias: 0.01 },
  { name: 'Banjara Hills', city: 'Hyderabad', region: 'South', weight: 9, rejectBias: -0.02 },
  { name: 'Salt Lake', city: 'Kolkata', region: 'East', weight: 7, rejectBias: 0.11 },
  { name: 'Saheed Nagar', city: 'Bhubaneswar', region: 'East', weight: 5, rejectBias: 0.08 },
] as const;

const PRODUCTS: Record<Segment, readonly string[]> = {
  Retail: ['Savings Account', 'Credit Card', 'Personal Loan'],
  SME: ['Current Account', 'Business Loan', 'Merchant Services'],
  Corporate: ['Current Account', 'Trade Finance', 'Cash Management'],
};
const APPLICATION_CHANNELS = ['Mobile App', 'Website', 'In-branch', 'Relationship Manager'] as const;
const TRANSACTION_CHANNELS = ['UPI', 'Mobile App', 'Internet Banking', 'In-branch', 'ATM'] as const;
const TRANSACTION_TYPES = ['Deposit', 'Withdrawal', 'Transfer', 'Card Payment', 'Loan Repayment'] as const;
const REJECTION_REASONS = [
  'Incomplete KYC',
  'Low credit score',
  'Failed sanctions screening',
  'Insufficient income',
  'Duplicate application',
] as const;

const BASE_REJECT_RATE: Record<Segment, number> = { Retail: 0.18, SME: 0.24, Corporate: 0.13 };
const MEDIAN_AMOUNT: Record<Segment, number> = { Retail: 6_000, SME: 60_000, Corporate: 450_000 };

const FIRST = 'Aarav Diya Vihaan Ananya Kabir Isha Rohan Meera Arjun Saanvi Dev Nisha Karan Priya Imran Fatima Joseph Leela Manish Tara'.split(' ');
const LAST = 'Sharma Patel Iyer Khan Reddy Das Mehta Nair Singh Gupta Bose Joshi Menon Kapoor Rao Fernandes Mishra Shetty Verma Pillai'.split(' ');
const FIRM = 'Sunrise Lotus Banyan Monsoon Indus Saffron Peacock Himalaya Coral Zenith Orchid Falcon Marigold Vertex Nilgiri Deccan'.split(' ');
const TRADE = 'Textiles Foods Logistics Pharma Motors Interiors Software Ceramics Exports Energy Retail Packaging'.split(' ');

/** Small deterministic PRNG (mulberry32). */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const toIso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Creates the schema and fills an empty database. */
export function createAndSeed(db: DatabaseSync): void {
  const random = createRandom(20260101);
  const start = Date.parse(DATA_FROM);
  const end = Date.parse(DATA_AS_OF);

  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const pickWeighted = <T extends { weight: number }>(items: readonly T[]): T => {
    let roll = random() * items.reduce((sum, item) => sum + item.weight, 0);
    for (const item of items) {
      roll -= item.weight;
      if (roll < 0) return item;
    }
    return items[items.length - 1] as T;
  };
  const pickSegment = (): Segment => {
    const roll = random();
    return roll < 0.62 ? 'Retail' : roll < 0.9 ? 'SME' : 'Corporate';
  };
  const logNormal = (median: number, sigma: number) => {
    const z = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    return median * Math.exp(sigma * z);
  };

  db.exec(SCHEMA_SQL);

  const insertBranch = db.prepare('INSERT INTO branches VALUES (?, ?, ?, ?)');
  const insertCustomer = db.prepare('INSERT INTO customers VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insertApplication = db.prepare(
    'INSERT INTO onboarding_applications VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insertTransaction = db.prepare('INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?)');

  const customers: { id: number; segment: Segment; joined: number; scale: number }[] = [];
  const addCustomer = (segment: Segment, branchId: number, joined: number): number => {
    const id = customers.length + 1;
    const name =
      segment === 'Retail'
        ? `${pick(FIRST)} ${pick(LAST)}`
        : `${pick(FIRM)} ${pick(TRADE)} ${segment === 'SME' ? 'LLP' : 'Ltd'}`;
    const roll = random();
    const risk = roll < 0.65 ? 'Low' : roll < 0.92 ? 'Medium' : 'High';
    insertCustomer.run(id, `C${String(id).padStart(5, '0')}`, name, segment, risk, branchId, toIso(joined));
    // Per-customer scale gives "top customers" questions a clear head and long tail.
    customers.push({ id, segment, joined, scale: logNormal(1, 0.8) });
    return id;
  };

  db.exec('BEGIN');
  const insertMeta = db.prepare('INSERT INTO metadata VALUES (?, ?)');
  insertMeta.run('data_from', DATA_FROM);
  insertMeta.run('data_as_of', DATA_AS_OF);

  const branches = BRANCHES.map((branch, index) => ({ ...branch, id: index + 1 }));
  for (const b of branches) insertBranch.run(b.id, b.name, b.city, b.region);

  for (let i = 0; i < LEGACY_CUSTOMERS; i++) {
    addCustomer(pickSegment(), pickWeighted(branches).id, start - int(1, 700) * DAY_MS);
  }

  const totalDays = (end - start) / DAY_MS;
  for (let id = 1; id <= APPLICATIONS; id++) {
    const branch = pickWeighted(branches);
    const segment = pickSegment();
    // The exponent skews submissions later, producing gentle growth.
    const submitted = start + Math.floor(random() ** 0.8 * (totalDays + 1)) * DAY_MS;
    const decided = submitted + int(segment === 'Retail' ? 1 : 4, segment === 'Retail' ? 12 : 25) * DAY_MS;

    let status = 'Pending';
    if (decided <= end) {
      const rejectRate = BASE_REJECT_RATE[segment] + branch.rejectBias;
      const roll = random();
      status = roll < rejectRate ? 'Rejected' : roll < rejectRate + 0.05 ? 'Withdrawn' : 'Approved';
    }
    insertApplication.run(
      id,
      branch.id,
      status === 'Approved' ? addCustomer(segment, branch.id, decided) : null,
      segment,
      pick(PRODUCTS[segment]),
      pick(APPLICATION_CHANNELS),
      status,
      status === 'Rejected' ? pick(REJECTION_REASONS) : null,
      toIso(submitted),
      status === 'Pending' ? null : toIso(decided),
    );
  }

  for (let id = 1; id <= TRANSACTIONS; id++) {
    const occurred = start + Math.floor(random() ** 0.85 * (totalDays + 1)) * DAY_MS;
    // Legacy customers predate the window, so an eligible customer always exists.
    let customer = pick(customers);
    while (customer.joined > occurred) customer = pick(customers);
    const amount = logNormal(MEDIAN_AMOUNT[customer.segment] * customer.scale, 0.7);
    insertTransaction.run(
      id,
      customer.id,
      pick(TRANSACTION_TYPES),
      pick(TRANSACTION_CHANNELS),
      random() < 0.04 ? 'Failed' : 'Completed',
      Math.max(100, Math.round(amount * 100)),
      toIso(occurred),
    );
  }
  db.exec('COMMIT');
}

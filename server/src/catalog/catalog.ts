import type { Dataset, DatasetId, Dimension } from './types.js';

/**
 * The semantic layer: the complete list of things a question can touch.
 * It is the allow-list for query plans, the only source of SQL fragments, and the
 * vocabulary given to the interpreters. Adding a metric here enables it everywhere.
 */

const SEGMENTS = ['Retail', 'SME', 'Corporate'] as const;

const month = (column: string): Dimension => ({
  label: 'Month',
  plural: 'months',
  sql: `strftime('%Y-%m', ${column})`,
  format: 'month',
  synonyms: 'monthly|months?|month[- ]by[- ]month|over time|trends?',
});

const segment = (column: string): Dimension => ({
  label: 'Segment',
  plural: 'segments',
  sql: column,
  format: 'text',
  values: SEGMENTS,
  synonyms: 'customer segments?|segments?|segmentation|customer types?',
});

const branch: Dimension = {
  label: 'Branch',
  plural: 'branches',
  sql: 'b.name',
  format: 'text',
  values: [
    'Andheri', 'Bandra Kurla', 'Koregaon Park', 'Connaught Place', 'Gomti Nagar',
    'Indiranagar', 'T Nagar', 'Banjara Hills', 'Salt Lake', 'Saheed Nagar',
  ],
  synonyms: 'branch(?:es)?',
};

const region: Dimension = {
  label: 'Region',
  plural: 'regions',
  sql: 'b.region',
  format: 'text',
  values: ['North', 'South', 'East', 'West'],
  synonyms: 'regions?|regional|zones?',
};

const city: Dimension = {
  label: 'City',
  plural: 'cities',
  sql: 'b.city',
  format: 'text',
  values: ['Mumbai', 'Pune', 'New Delhi', 'Lucknow', 'Bengaluru', 'Chennai', 'Hyderabad', 'Kolkata', 'Bhubaneswar'],
  synonyms: 'city|cities',
};

const countStatus = (status: string) => `COALESCE(SUM(a.status = '${status}'), 0)`;
const DECIDED = `SUM(a.status IN ('Approved', 'Rejected'))`;
const COMPLETED_AMOUNT = `CASE WHEN t.status = 'Completed' THEN t.amount_minor END`;

const applications: Dataset = {
  id: 'applications',
  label: 'Onboarding applications',
  description: 'Applications to open a product, with their outcome and turnaround.',
  tables: ['onboarding_applications', 'branches'],
  from: 'onboarding_applications a JOIN branches b ON b.id = a.branch_id',
  dateColumn: 'a.submitted_on',
  dateLabel: 'submission date',
  metrics: {
    rejection_rate: {
      label: 'Rejection rate',
      sql: `1.0 * SUM(a.status = 'Rejected') / NULLIF(${DECIDED}, 0)`,
      format: 'percent',
      additive: false,
      definition: 'Rejection rate = rejected ÷ (approved + rejected). Pending and withdrawn applications are excluded.',
      synonyms: 'reject(?:ion|ed)?s? (?:rates?|ratios?|percentages?)|(?:rate|percentage) of reject(?:ion|ed)s?',
      companions: ['rejected_count', 'decided_count'],
    },
    approval_rate: {
      label: 'Approval rate',
      sql: `1.0 * SUM(a.status = 'Approved') / NULLIF(${DECIDED}, 0)`,
      format: 'percent',
      additive: false,
      definition: 'Approval rate = approved ÷ (approved + rejected). Pending and withdrawn applications are excluded.',
      synonyms: '(?:approv(?:al|ed)|acceptance|conversion)s? (?:rates?|ratios?|percentages?)|(?:rate|percentage) of approvals?',
      companions: ['approved_count', 'decided_count'],
    },
    avg_processing_days: {
      label: 'Avg. processing time',
      sql: 'AVG(julianday(a.decided_on) - julianday(a.submitted_on))',
      format: 'days',
      additive: false,
      definition: 'Processing time = days from submission to decision or withdrawal. Pending applications are excluded.',
      synonyms: '(?:average |avg |mean )?(?:processing|turnaround|decision|approval)[- ](?:times?|days)|turnaround|how long',
      companions: ['application_count'],
    },
    rejected_count: {
      label: 'Rejected applications',
      sql: countStatus('Rejected'),
      format: 'integer',
      additive: true,
      definition: 'Rejected applications are counted by the date they were submitted.',
      synonyms: 'rejected(?: onboarding)?(?: applications?)?|rejections?|declined(?: applications?)?',
    },
    approved_count: {
      label: 'Approved applications',
      sql: countStatus('Approved'),
      format: 'integer',
      additive: true,
      definition: 'Approved applications are counted by the date they were submitted.',
      synonyms: 'approved(?: onboarding)?(?: applications?)?|approvals?',
    },
    pending_count: {
      label: 'Pending applications',
      sql: countStatus('Pending'),
      format: 'integer',
      additive: true,
      definition: 'Pending applications have no decision yet.',
      synonyms: 'pending(?: onboarding)?(?: applications?)?|(?:open|undecided) applications?',
    },
    decided_count: {
      label: 'Decided applications',
      sql: `COALESCE(${DECIDED}, 0)`,
      format: 'integer',
      additive: true,
      definition: 'Decided applications = approved + rejected.',
      synonyms: 'decided applications?',
    },
    application_count: {
      label: 'Applications',
      sql: 'COUNT(*)',
      format: 'integer',
      additive: true,
      definition: 'Applications include every status and are counted by submission date.',
      synonyms:
        '(?:onboarding )?applications?(?: volumes?| counts?)?|onboarding(?: volumes?| counts?| numbers?)?|onboarded',
    },
  },
  dimensions: {
    month: month('a.submitted_on'),
    segment: segment('a.segment'),
    branch,
    region,
    city,
    product: {
      label: 'Product',
      plural: 'products',
      sql: 'a.product',
      format: 'text',
      values: [
        'Savings Account', 'Credit Card', 'Personal Loan', 'Current Account',
        'Business Loan', 'Merchant Services', 'Trade Finance', 'Cash Management',
      ],
      synonyms: 'products?|product types?',
    },
    channel: {
      label: 'Channel',
      plural: 'channels',
      sql: 'a.channel',
      format: 'text',
      values: ['Mobile App', 'Website', 'In-branch', 'Relationship Manager'],
      synonyms: 'channels?',
    },
    status: {
      label: 'Status',
      plural: 'statuses',
      sql: 'a.status',
      format: 'text',
      values: ['Approved', 'Rejected', 'Pending', 'Withdrawn'],
      synonyms: 'status(?:es)?|outcomes?',
    },
    rejection_reason: {
      label: 'Rejection reason',
      plural: 'rejection reasons',
      sql: 'a.rejection_reason',
      format: 'text',
      values: [
        'Incomplete KYC', 'Low credit score', 'Failed sanctions screening',
        'Insufficient income', 'Duplicate application',
      ],
      synonyms: '(?:rejection |decline )?reasons?(?: for rejections?)?|why',
    },
  },
};

const transactions: Dataset = {
  id: 'transactions',
  label: 'Banking transactions',
  description: 'Customer transactions with type, channel and value.',
  tables: ['transactions', 'customers', 'branches'],
  from: 'transactions t JOIN customers c ON c.id = t.customer_id JOIN branches b ON b.id = c.branch_id',
  dateColumn: 't.occurred_on',
  dateLabel: 'transaction date',
  metrics: {
    failure_rate: {
      label: 'Failure rate',
      sql: `1.0 * SUM(t.status = 'Failed') / NULLIF(COUNT(*), 0)`,
      format: 'percent',
      additive: false,
      definition: 'Failure rate = failed ÷ all attempted transactions.',
      synonyms: '(?:transaction )?fail(?:ure|ed)s?(?: transactions?)? (?:rates?|ratios?|percentages?)',
      companions: ['failed_count', 'transaction_count'],
    },
    failed_count: {
      label: 'Failed transactions',
      sql: `COALESCE(SUM(t.status = 'Failed'), 0)`,
      format: 'integer',
      additive: true,
      definition: 'Failed transactions moved no money and are excluded from value metrics.',
      synonyms: 'failed(?: transactions?)?|(?:transaction )?failures?',
    },
    avg_transaction_value: {
      label: 'Avg. transaction value',
      sql: `AVG(${COMPLETED_AMOUNT}) / 100.0`,
      format: 'currency',
      additive: false,
      definition: 'Average value covers completed transactions only.',
      synonyms: '(?:average|avg|mean) (?:transactions?|payment)(?: (?:values?|sizes?|amounts?))?',
      companions: ['transaction_count'],
    },
    transaction_count: {
      label: 'Transactions',
      sql: `COALESCE(SUM(t.status = 'Completed'), 0)`,
      format: 'integer',
      additive: true,
      definition: 'Transaction counts cover completed transactions only.',
      synonyms: '(?:number|count) of transactions?|how many transactions?|transactions? (?:counts?|volumes?|numbers?)',
    },
    transaction_value: {
      label: 'Transaction value',
      sql: `COALESCE(SUM(${COMPLETED_AMOUNT}), 0) / 100.0`,
      format: 'currency',
      additive: true,
      definition: 'Transaction value is the gross sum of completed transactions of every type, incoming and outgoing.',
      synonyms:
        '(?:total |gross )?transactions? (?:values?|amounts?|totals?)|(?:values?|amounts?) of transactions?|transactions?|transacted|spend(?:ing)?',
      companions: ['transaction_count'],
    },
  },
  dimensions: {
    month: month('t.occurred_on'),
    segment: segment('c.segment'),
    customer: {
      label: 'Customer',
      plural: 'customers',
      // Names repeat, so the code keeps two customers from being merged into one.
      sql: `c.name || ' (' || c.customer_code || ')'`,
      format: 'text',
      synonyms: 'customers?|clients?',
    },
    branch,
    region,
    city,
    type: {
      label: 'Transaction type',
      plural: 'transaction types',
      sql: 't.type',
      format: 'text',
      values: ['Deposit', 'Withdrawal', 'Transfer', 'Card Payment', 'Loan Repayment'],
      synonyms: '(?:transaction )?types?',
    },
    channel: {
      label: 'Channel',
      plural: 'channels',
      sql: 't.channel',
      format: 'text',
      values: ['UPI', 'Mobile App', 'Internet Banking', 'In-branch', 'ATM'],
      synonyms: 'channels?',
    },
  },
};

const customers: Dataset = {
  id: 'customers',
  label: 'Customers and branches',
  description: 'The customer base by segment, risk rating and home branch.',
  tables: ['customers', 'branches'],
  from: 'customers c JOIN branches b ON b.id = c.branch_id',
  dateColumn: 'c.joined_on',
  dateLabel: 'joining date',
  metrics: {
    customer_count: {
      label: 'Customers',
      sql: 'COUNT(*)',
      format: 'integer',
      additive: true,
      definition: 'Customers are counted by the date they joined.',
      synonyms: '(?:number|count) of customers?|how many customers?|customer (?:counts?|base|numbers?)|new customers?|customers?',
    },
  },
  dimensions: {
    month: month('c.joined_on'),
    segment: segment('c.segment'),
    risk_rating: {
      label: 'Risk rating',
      plural: 'risk ratings',
      sql: 'c.risk_rating',
      format: 'text',
      values: ['Low', 'Medium', 'High'],
      synonyms: 'risk(?: (?:ratings?|levels?|categor(?:y|ies)))?',
    },
    branch,
    region,
    city,
  },
};

export const CATALOG: Readonly<Record<DatasetId, Dataset>> = { applications, transactions, customers };

export const SUGGESTED_QUESTIONS = [
  'Show monthly onboarding applications by customer segment',
  'Which branches have the highest rejection rate?',
  'Compare retail and SME onboarding volumes',
  'Show the top five customers by transaction value',
  'What are the main rejection reasons in 2026?',
  'Monthly transaction value for the last 12 months',
];

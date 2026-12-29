/**
 * Three logically distinct datasets: branches/customers, onboarding, transactions.
 * Money is stored as integer minor units (paise) to avoid floating-point drift.
 */
export const SCHEMA_SQL = `
CREATE TABLE metadata (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE branches (
  id     INTEGER PRIMARY KEY,
  name   TEXT NOT NULL UNIQUE,
  city   TEXT NOT NULL,
  region TEXT NOT NULL CHECK (region IN ('North', 'South', 'East', 'West'))
) STRICT;

CREATE TABLE customers (
  id            INTEGER PRIMARY KEY,
  customer_code TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  segment       TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  risk_rating   TEXT NOT NULL CHECK (risk_rating IN ('Low', 'Medium', 'High')),
  branch_id     INTEGER NOT NULL REFERENCES branches (id),
  joined_on     TEXT NOT NULL
) STRICT;

CREATE TABLE onboarding_applications (
  id               INTEGER PRIMARY KEY,
  branch_id        INTEGER NOT NULL REFERENCES branches (id),
  customer_id      INTEGER REFERENCES customers (id), -- set once approved
  segment          TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  product          TEXT NOT NULL,
  channel          TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('Approved', 'Rejected', 'Pending', 'Withdrawn')),
  rejection_reason TEXT,
  submitted_on     TEXT NOT NULL,
  decided_on       TEXT,
  CHECK ((status = 'Rejected') = (rejection_reason IS NOT NULL)),
  CHECK ((status = 'Pending') = (decided_on IS NULL)),
  CHECK ((status = 'Approved') = (customer_id IS NOT NULL))
) STRICT;

CREATE TABLE transactions (
  id           INTEGER PRIMARY KEY,
  customer_id  INTEGER NOT NULL REFERENCES customers (id),
  type         TEXT NOT NULL,
  channel      TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('Completed', 'Failed')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  occurred_on  TEXT NOT NULL
) STRICT;

CREATE INDEX idx_customers_branch    ON customers (branch_id);
CREATE INDEX idx_applications_date   ON onboarding_applications (submitted_on);
CREATE INDEX idx_applications_branch ON onboarding_applications (branch_id);
CREATE INDEX idx_transactions_date   ON transactions (occurred_on);
CREATE INDEX idx_transactions_cust   ON transactions (customer_id);
`;

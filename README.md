# Conversational Data Analyst

Ask business questions about banking data in plain English and get a written answer, KPI cards, a chart and a table, each of which can be copied.

The AI never writes SQL. It fills in a small typed query plan, which the server checks against an allow-list and compiles into parameterised SQL.

## Quick start

Requires Node.js 22.13 or later. SQLite is built into Node, so there is no database to install and no native code to compile.

```bash
npm install
npm run db:seed
npm run dev
```

Open http://localhost:5173. No API key is needed: by default a built-in rule-based interpreter stands in for the AI.

| Command | Purpose |
|---|---|
| `npm test` | Server and client tests |
| `npm run typecheck` | Strict TypeScript checks |
| `npm run build` | Production builds of both apps |
| `npm run db:seed` | Recreate the database (stop the server first) |

### Using Claude instead of the mock

Copy `.env.example` to `.env`, set `LLM_PROVIDER=anthropic`, and provide credentials:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

The default model, `claude-opus-5-6`, requires 30-day data retention at the provider. Set `LLM_MODEL` to change it.

## Questions to try

- Show monthly onboarding applications by customer segment
- Which branches have the highest rejection rate?
- Compare retail and SME onboarding volumes
- Show the top five customers by transaction value
- Rejection rate at the Andheri branch in Q1 2026
- Compare deposits and withdrawals by month
- What is the weather in Mumbai? (declined, with suggestions)

## Architecture

```mermaid
flowchart LR
  Q[Question] --> I[Interpreter<br/>mock or Claude]
  I -->|query plan, untrusted| V[Validate against catalog]
  V --> B[Build parameterised SQL]
  B --> D[(SQLite, read-only)]
  D --> P[Write answer, KPIs, chart]
  P --> UI[React chat]
```

| Path | Responsibility |
|---|---|
| `shared/index.d.ts` | API contract used by both apps (types only) |
| `server/src/catalog` | Semantic layer: every dataset, metric, dimension and allowed value |
| `server/src/interpreter` | Question to plan. Mock and Claude share one interface |
| `server/src/query` | Plan validation, SQL builder, execution |
| `server/src/presentation` | Rows to answer text, KPIs and chart specification |
| `server/src/http` | Express app, input validation, error handling |
| `server/src/db` | Schema, seed script, read-only connection |
| `client/src` | React chat UI, Recharts charts, copy actions |

### Security controls

- **No AI-generated SQL.** A plan can only name catalog entries. SQL text comes from the catalog, and values are bound parameters.
- **Read-only database access.** The API opens SQLite read-only, so a write would fail even if every other check did.
- **Data minimisation.** The model receives the question and the catalog, never rows or customer names. Answers are written by templates from query results, so the AI cannot invent a figure.
- **API hardening.** Request validation, a 10 KB body limit, rate limiting, a CORS allow-list and Helmet headers. Internal errors are logged with a request ID and never returned.
- **Safe copying.** Text that a spreadsheet would run as a formula is escaped.

### API

`POST /api/chat` with `{ "question": "..." }`. `GET /api/catalog` and `GET /api/health` are also available.

```jsonc
{ "success": true,  "data": { "answer": "...", "kpis": [], "chart": {}, "table": {}, "warnings": [], "explanation": {} }, "requestId": "..." }
{ "success": false, "error": { "code": "UNSUPPORTED_QUESTION", "message": "...", "suggestions": [] }, "requestId": "..." }
```

Status codes: 400 invalid input, 422 a question the data cannot answer, 429 rate limited, 500 internal error.

## Sample data

The seed script generates the same fictional data every time: 10 branches, about 2,000 customers, 2,400 onboarding applications and 12,000 transactions, from January 2025 to December 2026.

## Assumptions

- Rejection rate is rejected ÷ (approved + rejected). Pending and withdrawn applications are left out.
- Applications are counted by submission date.
- Transaction value is the gross sum of completed transactions, incoming and outgoing. Failed ones are excluded.
- Relative dates such as "last month" count from the last day of the data (31 December 2026), not from today.
- "Last 12 months" includes the current month.
- Amounts are in Indian rupees, stored as whole paise.

Each answer shows how the question was read, the definitions used and the SQL under "How I got this".

## Completed functionality

- Chat interface with suggestions, loading, error and retry states, usable on mobile and in dark mode
- Natural-language questions across three datasets, with filters, date ranges, rankings and comparisons
- Text answers, KPI cards, line charts, bar charts and tables
- Copying the answer as text, the data as spreadsheet cells and the chart as a PNG
- Mock interpreter and Claude interpreter, with automatic fallback to the mock if Claude fails
- Clear handling of unsupported questions, ignored words, empty results and server errors
- Automated tests that check the four sample questions against independently written SQL, plus plan validation and API errors

## Known limitations

- Each question stands alone. Follow-ups such as "now only for SME" are not understood.
- One question can use one dataset and at most two breakdowns.
- The mock interpreter recognises a fixed vocabulary. It lists the words it ignored, but it can still misread unusual phrasing.
- The Claude interpreter is tested against canned responses, not the live API.
- There is no sign-in, so every user sees all data, including customer names.
- Queries run synchronously. That suits this data size, but one slow query would block others.
- `node:sqlite` is still marked experimental in some Node versions.

## Productionising

1. **Access control:** single sign-on, role and branch-level row filters added by the server, masked customer names, and SQL details limited to analysts.
2. **Database:** PostgreSQL read replica with a least-privilege role, statement timeouts, connection pooling and versioned migrations.
3. **AI quality:** an evaluation set of real questions run on every prompt, model or catalog change, with user feedback and cost tracking.
4. **Operations:** structured logs, tracing, an audit trail of who asked what, a shared rate-limit store, and secrets in a vault.
5. **Delivery:** CI running type checks, tests and dependency scans, container images and staged rollouts.
6. **Product:** conversation memory, saved questions, and catalog definitions owned by the business.

## AI tool disclosure

**Tools used:** Claude Code (Claude Opus 5.6) wrote the application code, tests, seed data and this README from the assignment brief. Commits it made carry a `Co-Authored-By` line.

**Architectural decisions proposed by Claude Code:** the query plan instead of generated SQL, the semantic catalog, the swappable interpreter with fallback, template-written answers and the read-only connection.

**Implementation decisions proposed by Claude Code:** `node:sqlite` (chosen after `better-sqlite3` needed a C++ toolchain to install), Recharts, Zod, the metric definitions above and the deterministic seed.

**Architectural decisions I made personally:** _TODO: candidate to complete_

**Implementation decisions I made personally:** _TODO: candidate to complete_

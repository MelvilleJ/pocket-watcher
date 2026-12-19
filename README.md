# Pocket Watcher

A household budget tracker: income, expenses, subscriptions, and debts, with monthly
budgeting (plan → lock → track actuals), a debt payoff roadmap and audit logging. It is a
single Next.js web app with a responsive layout, installable on phones as a web app.

## Web app setup

1. **Database.** You need a Postgres server reachable at `DATABASE_URL` (see `.env`).
   Options:
   - Point `.env`'s `DATABASE_URL` at an existing Postgres server you already run.
   - `npm run db:up` / `npm run db:down`: Postgres via Docker Compose (requires Docker Desktop).
   - `npm run db:local`: runs a real Postgres server with no Docker/install required
     (via the `embedded-postgres` package); data lives in `.local-postgres-data/` (gitignored).
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and a random `SESSION_SECRET`.
3. Create the database (if it doesn't exist yet) and apply the schema:
   ```bash
   npm run db:migrate
   ```
4. `npm run dev` and open http://localhost:3000.

Other DB scripts: `npm run db:generate` (generate a new migration after editing
`lib/db/schema.ts`), `npm run db:studio` (Drizzle Studio browser UI).

## Subscription charges

Each billing date of a subscription becomes an expense linked to it. Charges dated
before the subscription was added (or before this feature shipped) are marked paid;
new ones start unpaid and only count toward totals once marked paid on the
Transactions page.

Charges are generated when a subscription is created and by a daily job. Set
`CRON_SECRET` in `.env`, then schedule:

```bash
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/subscription-charges
```

The job is idempotent and backfills anything missed, so a skipped day is caught up on
the next run. With a systemd timer, `Persistent=true` also runs it at boot if the
machine was off at the scheduled time.

## Monthly report email

Opt-in per user: Settings → Account → Monthly report. Once a month the job emails each person who turned it on a
summary of the month that just closed, written by their AI model from their own figures (income, money out, net, top
categories, and how the net compares to the month before). Sending needs `SMTP_PASSWORD` (see the auth emails) and
an AI model configured in Settings.

Set `CRON_SECRET` in `.env`, then schedule, e.g. on the 1st:

```bash
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/monthly-reports
```

Each month is only sent once, and a month with nothing recorded in it is skipped, so a repeated or missed run is
safe. `?year=2026&month=2` (month 0-11) sends an older month to everyone who is opted in.

The same card has **Send a test now**, which emails you the report for the month that just closed straight away.
It doesn't count as that month's report, so the scheduled run still goes out.

## Tech notes

- **Backend:** Next.js 16 App Router, Drizzle ORM, PostgreSQL, Better Auth for sign-in.
  An `audit_logs` table records every create/update/delete with before/after snapshots.
- **Charts:** Recharts, following a validated categorical/sequential color system for
  light and dark mode.

import Link from "next/link";
import { requireUser } from "@/lib/auth/dal";
import {
  getCashFlowTotals,
  getDepoNameLookup,
  listDeposWithBalances,
  listTransactions,
  type TransactionRow,
  type TransactionType,
} from "@/lib/queries/depos";
import { getExpenseCategories, getIncomeSources } from "@/lib/queries/lists";
import { listPendingTransactions } from "@/lib/queries/email-import";
import { toDateKey } from "@/lib/email/template";
import { ReviewInbox } from "@/components/email-import/review-inbox";
import { countEmailsWaitingForAi } from "@/lib/email/ai-catchup";
import { TransactionForm } from "@/components/forms/transaction-form";
import { TransactionRow as TransactionListRow } from "@/components/transaction-row";
import { DepoList } from "@/components/depo-list";
import { DepoBadge } from "@/components/depo-icon";
import { FocalPanel } from "@/components/focal-panel";
import { PageHero } from "@/components/page-hero";
import { Money } from "@/components/money";

const TYPE_FILTERS: { value?: TransactionType; label: string }[] = [
  { label: "All" },
  { value: "income", label: "In" },
  { value: "expense", label: "Out" },
  { value: "transfer", label: "Transfers" },
  { value: "debt", label: "Debts" },
];

function formatCurrency(value: number, currency: string) {
  return `${currency}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDay(date: Date) {
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function groupByDay(rows: TransactionRow[]) {
  const groups: { key: string; date: Date; rows: TransactionRow[] }[] = [];
  for (const row of rows) {
    const key = dayKey(row.date);
    const last = groups.at(-1);
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, date: row.date, rows: [row] });
  }
  return groups;
}

function filterHref(params: { depo?: string; type?: string }) {
  const search = new URLSearchParams();
  if (params.depo) search.set("depo", params.depo);
  if (params.type) search.set("type", params.type);
  const query = search.toString();
  return query ? `/dashboard/transactions?${query}` : "/dashboard/transactions";
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ depo?: string; type?: string; review?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const [depos, lookup, categories, sources, pendingImports, waitingForAi] = await Promise.all([
    listDeposWithBalances(user.id),
    getDepoNameLookup(user.id),
    getExpenseCategories(user.id),
    getIncomeSources(user.id),
    listPendingTransactions(user.id),
    countEmailsWaitingForAi(user.id),
  ]);

  const activeDepo = depos.find((d) => d.id === params.depo);
  const activeType = TYPE_FILTERS.find((f) => f.value && f.value === params.type)?.value;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const [rows, { moneyIn: monthIn, moneyOut: monthOut }] = await Promise.all([
    listTransactions(user.id, { depoId: activeDepo?.id, type: activeType }),
    getCashFlowTotals(user.id, monthStart, monthEnd, activeDepo?.id),
  ]);
  const groups = groupByDay(rows);

  const total = depos.reduce((sum, d) => sum + d.balance, 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHero
        title="Transactions"
        description="Money in, out and between depos."
      />

      {waitingForAi > 0 && (
        <Link
          href="/dashboard/settings/ai"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:border-amber-400 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <span>
            <span className="font-medium">AI offline.</span> {waitingForAi} email{waitingForAi === 1 ? "" : "s"} waiting, read
            automatically once it&rsquo;s back.
          </span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      )}

      <ReviewInbox
        items={pendingImports.map((item) => ({ ...item, date: toDateKey(item.date) }))}
        depos={depos.map((d) => ({ id: d.id, name: d.name }))}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        sources={sources.map((src) => ({ id: src.id, name: src.name }))}
        currency={user.currency}
        initialEditing={params.review}
      />

      <FocalPanel
        label={activeDepo ? `In ${activeDepo.name}` : "Across your depos"}
        value={
          <Money
            currency={user.currency}
            amount={activeDepo?.balance ?? total}
            className={`money-display ${(activeDepo?.balance ?? total) < 0 ? "text-[color:var(--status-critical)]" : ""}`}
          />
        }
        rows={[
          {
            label: "In this month",
            value: <Money currency={user.currency} amount={monthIn} className="text-[color:var(--status-good)]" />,
          },
          { label: "Out this month", value: <Money currency={user.currency} amount={monthOut} /> },
        ]}
      />

      <section className="txn-log">
        <TransactionForm
          key={activeDepo?.id ?? "all"}
          depos={depos.map(({ id, name, color, icon }) => ({ id, name, color, icon }))}
          categories={categories}
          sources={sources}
          defaultDepoId={activeDepo?.id}
        />
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border)] px-5 py-3.5">
            <h2 className="text-sm">
              {activeDepo ? (
                <span className="inline-flex items-center gap-2">
                  <DepoBadge icon={activeDepo.icon} color={activeDepo.color} size="sm" />
                  {activeDepo.name}
                  <Link href={filterHref({ type: activeType })} className="txn-clear" scroll={false}>
                    Clear
                  </Link>
                </span>
              ) : (
                "All transactions"
              )}
            </h2>
            <nav className="txn-filters" aria-label="Filter by type">
              {TYPE_FILTERS.map((f) => (
                <Link
                  key={f.label}
                  href={filterHref({ depo: activeDepo?.id, type: f.value })}
                  className={`txn-filter ${activeType === f.value ? "is-active" : ""}`}
                  scroll={false}
                >
                  {f.label}
                </Link>
              ))}
            </nav>
          </div>

          {groups.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[color:var(--muted)]">
              Nothing logged {activeDepo ? `for ${activeDepo.name} ` : ""}yet.
            </p>
          ) : (
            <ol className="flex flex-col">
              {groups.map((group) => (
                <li key={group.key}>
                  <p className="txn-day">{formatDay(group.date)}</p>
                  <ul>
                    {group.rows.map((row) => (
                      <TransactionListRow
                        key={`${row.type}-${row.id}`}
                        row={row}
                        lookup={lookup}
                        depos={depos.map(({ id, name, color, icon }) => ({ id, name, color, icon }))}
                        categories={categories}
                        sources={sources}
                        currency={user.currency}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="overflow-hidden lg:sticky lg:top-6">
          <div className="flex items-baseline justify-between border-b border-[color:var(--border)] px-5 py-3.5">
            <h2 className="text-sm">Depos</h2>
            <span className="text-xs font-medium tabular-nums text-[color:var(--muted-soft)]">
              {formatCurrency(total, user.currency)}
            </span>
          </div>
          <DepoList depos={depos} currency={user.currency} activeDepoId={activeDepo?.id} />
        </section>
      </div>
    </div>
  );
}

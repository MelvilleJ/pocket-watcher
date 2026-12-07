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
import { TransactionControls, type GroupMode } from "@/components/transaction-filters";
import { DepoList } from "@/components/depo-list";
import { DepoBadge } from "@/components/depo-icon";
import { FocalPanel } from "@/components/focal-panel";
import { PageHero } from "@/components/page-hero";
import { Money } from "@/components/money";

const TYPES: TransactionType[] = ["income", "expense", "transfer", "debt"];

function formatCurrency(value: number, currency: string) {
  return `${currency}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDay(date: Date) {
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

// The group heading reads the same as the row under it: category or source name, or the two depos for a transfer.
function bucketLabel(row: TransactionRow) {
  if (row.type === "transfer") return "Transfers";
  return row.title || "Uncategorised";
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

// Grouped by what each transaction belongs to: its category, its income source, or its depo.
function groupByKey(rows: TransactionRow[], pick: (row: TransactionRow) => { key: string; sort: number }) {
  const buckets = new Map<string, { key: string; label: string; sort: number; rows: TransactionRow[] }>();
  for (const row of rows) {
    const { key, sort } = pick(row);
    const bucket = buckets.get(key);
    if (bucket) bucket.rows.push(row);
    else buckets.set(key, { key, label: bucketLabel(row), sort, rows: [row] });
  }
  // Money out first, biggest first, so the sections answer "where did it go" before "what came in".
  return [...buckets.values()]
    .map((b) => ({ ...b, amount: b.rows.reduce((sum, r) => sum + r.amount, 0) }))
    .sort((a, b) => a.sort - b.sort || b.amount - a.amount || a.label.localeCompare(b.label));
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ depo?: string; type?: string; category?: string; source?: string; q?: string; group?: string; review?: string }>;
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
  const activeType = TYPES.includes(params.type as TransactionType) ? (params.type as TransactionType) : undefined;
  const activeCategory = params.category ? categories.find((c) => c.id === params.category) : undefined;
  const activeSource = params.source ? sources.find((s) => s.id === params.source) : undefined;
  const searchTerm = params.q?.trim() ?? "";
  const groupMode: GroupMode =
    params.group === "category" || params.group === "depo" ? params.group : "day";
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const [rows, { moneyIn: monthIn, moneyOut: monthOut }] = await Promise.all([
    listTransactions(user.id, {
      depoId: activeDepo?.id,
      type: activeType,
      categoryId: activeCategory?.id,
      sourceId: activeSource?.id,
      search: searchTerm,
    }),
    getCashFlowTotals(user.id, monthStart, monthEnd, activeDepo?.id),
  ]);
  const filterParams = {
    depo: activeDepo?.id,
    type: activeType,
    category: activeCategory?.id,
    source: activeSource?.id,
    q: searchTerm || undefined,
  };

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
            <h2 className="text-sm">{activeDepo ? activeDepo.name : "All transactions"}</h2>
            {activeDepo && (
              <span className="inline-flex items-center gap-2 text-xs text-[color:var(--muted)]">
                <DepoBadge icon={activeDepo.icon} color={activeDepo.color} size="sm" />
                {formatCurrency(activeDepo.balance, user.currency)}
              </span>
            )}
          </div>

          <TransactionControls
            params={filterParams}
            depos={depos.map(({ id, name }) => ({ id, name }))}
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            sources={sources.map((s) => ({ id: s.id, name: s.name }))}
            activeType={activeType}
            groupMode={groupMode}
          />

          {rows.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[color:var(--muted)]">
              {searchTerm || activeCategory || activeSource || activeType
                ? "No transactions match these filters."
                : `Nothing logged ${activeDepo ? `for ${activeDepo.name} ` : ""}yet.`}
            </p>
          ) : groupMode === "day" ? (
            <ol className="flex flex-col">
              {groupByDay(rows).map((group) => (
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
          ) : (
            <div className="txn-groups">
              {groupByKey(
                rows,
                groupMode === "category"
                  ? (row) =>
                      row.type === "expense"
                        ? { key: `cat:${row.categoryId ?? row.title}`, sort: 0 }
                        : row.type === "income"
                          ? { key: `src:${row.title}`, sort: 1 }
                          : row.type === "debt"
                            ? { key: `debt:${row.title}`, sort: 2 }
                            : { key: "transfer", sort: 3 }
                  : (row) => {
                      const name = lookup.get(row.depoId ?? "")?.name ?? "No depo";
                      return { key: `depo:${name}`, sort: 0 };
                    }
              ).map((group) => (
                <section key={group.key}>
                  <p className="txn-day txn-group-head">
                    <span className="truncate">{group.label}</span>
                    <span className="txn-group-total">
                      <Money currency={user.currency} amount={group.amount} />
                      <span className="txn-group-count">
                        {group.rows.length} {group.rows.length === 1 ? "entry" : "entries"}
                      </span>
                    </span>
                  </p>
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
                </section>
              ))}
            </div>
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

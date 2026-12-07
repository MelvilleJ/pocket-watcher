"use client";

import { useState } from "react";
import Link from "next/link";
import { deleteTransaction, setExpensePaid } from "@/lib/actions/transactions";
import type { TransactionRow as Row } from "@/lib/queries/depos";
import { TransactionEditForm } from "@/components/forms/transaction-edit-form";

type DepoLookup = Map<string, { name: string; color: string; icon: string }>;

function formatCurrency(value: number, currency: string) {
  return `${currency}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function TransactionRow({
  row,
  lookup,
  depos,
  categories,
  sources,
  currency,
}: {
  row: Row;
  lookup: DepoLookup;
  depos: { id: string; name: string; color: string; icon: string }[];
  categories: { id: string; name: string }[];
  sources: { id: string; name: string }[];
  currency: string;
}) {
  const [editing, setEditing] = useState(false);

  const depoChip = (id: string | null) => {
    const depo = id ? lookup.get(id) : undefined;
    if (!depo) return <span className="txn-chip txn-chip-empty">No depo</span>;
    return (
      <span className="txn-chip" style={{ "--depo-color": depo.color } as React.CSSProperties}>
        <span className="txn-chip-dot" />
        <span className="truncate">{depo.name}</span>
      </span>
    );
  };

  if (editing) {
    return (
      <li className="txn-row txn-row-editing">
        <TransactionEditForm
          row={row}
          depos={depos}
          categories={categories}
          sources={sources}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="txn-row">
      <span className={`txn-type txn-type-${row.type}`} aria-hidden="true">
        {row.type === "income" ? "↓" : row.type === "expense" || row.type === "debt" ? "↑" : "⇄"}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm font-semibold text-[color:var(--foreground)] ${row.type === "transfer" ? "" : "truncate"}`}
        >
          {row.type === "transfer" ? (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              {depoChip(row.depoId)} <span className="text-[color:var(--muted-soft)]">→</span> {depoChip(row.toDepoId)}
            </span>
          ) : (
            row.title
          )}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[color:var(--muted)]">
          {row.type !== "transfer" && depoChip(row.depoId)}
          {row.type === "debt" && <span className="txn-debt">Debt payment</span>}
          {row.description && <span className="truncate">{row.description}</span>}
          {row.type === "income" && row.appliedMonth && (
            <span className="text-[color:var(--muted-soft)]">for {row.appliedMonth}</span>
          )}
          {row.type === "expense" && !row.paid && <span className="txn-unpaid">Unpaid</span>}
          {row.fee > 0 && <span className="txn-fee">+{formatCurrency(row.fee, currency)} fee</span>}
        </p>
      </div>
      <div className="txn-row-end">
        <span className={`txn-amount-value txn-amount-${row.type}`}>
          {row.type === "income" ? "+" : row.type === "expense" || row.type === "debt" ? "−" : ""}
          {formatCurrency(row.amount, currency)}
        </span>
        {row.type === "debt" ? (
          <Link
            href="/dashboard/debts"
            className="txn-row-action text-xs font-medium text-[color:var(--muted)] hover:underline"
          >
            View debt
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="txn-row-action text-xs font-medium text-[color:var(--muted)] hover:underline"
          >
            Edit
          </button>
        )}
        {row.type === "expense" && (
          <form className="txn-row-paid" action={setExpensePaid.bind(null, row.id, !row.paid)}>
            <button type="submit" className="text-xs font-medium text-[color:var(--muted)] hover:underline">
              {row.paid ? "Mark unpaid" : "Mark paid"}
            </button>
          </form>
        )}
        <form action={deleteTransaction.bind(null, row.type, row.id)}>
          <button type="submit" className="txn-row-action text-xs font-medium text-red-600 hover:underline">
            Delete
          </button>
        </form>
      </div>
    </li>
  );
}
"use client";

import { useActionState } from "react";
import { createDebtPayment } from "@/lib/actions/debts";

const fieldClass =
  "rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-sm";

export function DebtPaymentForm({
  debts,
  depos,
}: {
  debts: { id: string; name: string }[];
  depos: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(createDebtPayment, undefined);

  return (
    <form action={action} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
      <select
        name="debtId"
        required
        className={fieldClass}
        aria-label="Debt"
      >
        <option value="">Select debt</option>
        {debts.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <select name="depoId" defaultValue="" className={fieldClass} aria-label="Depo">
        <option value="">No depo</option>
        {depos.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <input
        type="date"
        name="date"
        required
        defaultValue={new Date().toISOString().slice(0, 10)}
        className={fieldClass}
      />
      <input
        name="description"
        placeholder="Description"
        className={fieldClass}
      />
      <input
        type="number"
        step="0.01"
        name="amount"
        placeholder="Amount"
        required
        className={fieldClass}
      />
      <button
        disabled={pending}
        type="submit"
        className="rounded-md bg-zinc-900 dark:bg-zinc-50 px-3 py-2 text-sm font-medium text-white dark:text-zinc-900 disabled:opacity-60"
      >
        {pending ? "Recording..." : "Record payment"}
      </button>
      {state?.error && <p className="col-span-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
"use client";

import { useCallback, useState } from "react";
import { updateTransaction } from "@/lib/actions/transactions";
import { CreatableSelect } from "@/components/forms/creatable-select";
import type { TransactionRow } from "@/lib/queries/depos";
import type { FormState } from "@/lib/validation/entities";

type DepoOption = { id: string; name: string; color: string; icon: string };

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function TransactionEditForm({
  row,
  depos,
  categories,
  sources,
  onDone,
}: {
  row: TransactionRow;
  depos: DepoOption[];
  categories: { id: string; name: string }[];
  sources: { id: string; name: string }[];
  onDone: () => void;
}) {
  const [state, setState] = useState<FormState>(undefined);
  const [pending, setPending] = useState(false);
  const [type, setType] = useState(row.type);
  const [fee, setFee] = useState(row.fee > 0 ? row.fee.toFixed(2) : "");

  const canTransfer = depos.length >= 2;
  const isIncome = type === "income";
  const isTransfer = type === "transfer";

  const onSubmit = useCallback(
    async (formData: FormData) => {
      setPending(true);
      const result = await updateTransaction(row.id, undefined, formData);
      setPending(false);
      setState(result);
      if (!result?.error) onDone();
    },
    [row.id, onDone]
  );

  return (
    <form className="txn-edit" action={onSubmit}>
      <input type="hidden" name="type" value={type} />

      <div className="txn-edit-modes" role="radiogroup" aria-label="Transaction type">
        {(["expense", "income", "transfer"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={type === value}
            className={`txn-mode txn-mode-${value} ${type === value ? "is-active" : ""}`}
            onClick={() => setType(value)}
          >
            {value === "expense" ? "Money out" : value === "income" ? "Money in" : "Transfer"}
          </button>
        ))}
      </div>

      <div className="txn-edit-grid">
        <label className="txn-field">
          <span className="txn-label">Amount</span>
          <input
            type="number"
            step="0.01"
            min="0"
            name="amount"
            defaultValue={row.amount.toFixed(2)}
            required
            inputMode="decimal"
          />
        </label>

        {isTransfer && (
          <label className="txn-field">
            <span className="txn-label">Fee / tax</span>
            <input
              type="number"
              step="0.01"
              min="0"
              name="fee"
              defaultValue={row.fee > 0 ? row.fee.toFixed(2) : ""}
              inputMode="decimal"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
            />
          </label>
        )}

        {isTransfer ? (
          canTransfer ? (
            <>
              <label className="txn-field">
                <span className="txn-label">From</span>
                <select name="fromDepoId" defaultValue={row.depoId ?? ""} required>
                  {depos.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="txn-field">
                <span className="txn-label">To</span>
                <select name="toDepoId" defaultValue={row.toDepoId ?? ""} required>
                  {depos
                    .filter((d) => d.id !== row.depoId)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                </select>
              </label>
            </>
          ) : (
            <p className="text-sm text-[color:var(--muted)]">Add at least two depos to move money between them.</p>
          )
        ) : (
          <>
            <label className="txn-field">
              <span className="txn-label">{isIncome ? "Into depo" : "Out of depo"}</span>
              <select name="depoId" defaultValue={row.depoId ?? ""}>
                <option value="">No depo</option>
                {depos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="txn-field">
              <span className="txn-label">{isIncome ? "Source" : "Category"}</span>
              <CreatableSelect
                name={isIncome ? "sourceName" : "categoryName"}
                defaultValue={row.title}
                options={(isIncome ? sources : categories).map((c) => ({ value: c.name }))}
                placeholder={isIncome ? "Choose source" : "Choose category"}
                newPlaceholder={isIncome ? "New source" : "New category"}
                required
              />
            </label>
          </>
        )}

        <label className="txn-field">
          <span className="txn-label">{isIncome ? "Received" : "Date"}</span>
          <input type="date" name="date" defaultValue={dateKey(row.date)} required />
        </label>

        {isIncome && (
          <label className="txn-field">
            <span className="txn-label">Applies to</span>
            <input
              type="month"
              name="appliedMonth"
              defaultValue={row.appliedMonth ?? dateKey(row.date).slice(0, 7)}
              required
            />
          </label>
        )}

        <label className="txn-field txn-description">
          <span className="txn-label">Description</span>
          <input type="text" name="description" defaultValue={row.description ?? ""} placeholder="Optional note" />
        </label>

        {type === "expense" && (
          <label className="txn-paid">
            <input type="checkbox" name="paid" defaultChecked={row.paid} value="true" />
            Paid
          </label>
        )}

        <div className="txn-edit-actions">
          <button disabled={pending} type="submit" className={`txn-submit txn-submit-${type}`}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          <button type="button" onClick={onDone} disabled={pending} className="txn-edit-cancel">
            Cancel
          </button>
          {state?.error && <p className="text-sm text-[color:var(--status-critical)]">{state.error}</p>}
        </div>
      </div>
    </form>
  );
}
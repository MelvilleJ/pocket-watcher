"use client";

import { useState, useTransition } from "react";
import {
  applyTemplateToBudget,
  clearBudget,
  removeBudgetTemplate,
  saveBudgetTemplate,
} from "@/lib/actions/budgets";

const buttonClass =
  "rounded-md border border-black/15 px-3 py-1.5 text-sm font-medium disabled:opacity-50 dark:border-white/15";
const fieldClass =
  "min-w-0 rounded-md border border-black/15 bg-transparent px-2 py-1.5 text-sm dark:border-white/15";

async function flushPendingEdits() {
  const pending: Promise<void>[] = [];
  window.dispatchEvent(new CustomEvent("budget-save-now", { detail: { pending } }));
  await Promise.all(pending);
}

export function BudgetTemplates({
  budgetId,
  isLocked,
  templates,
}: {
  budgetId: string;
  isLocked: boolean;
  templates: { id: string; name: string }[];
}) {
  const [selectedId, setSelectedId] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const selected = templates.find((t) => t.id === selectedId) ?? templates[0];

  const run = (task: () => Promise<{ error?: string }>, success: string) =>
    startTransition(async () => {
      const result = await task();
      setMessage(result.error ? { tone: "error", text: result.error } : { tone: "ok", text: success });
    });

  return (
    <section className="rounded-xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-zinc-950">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <label htmlFor="budget-template" className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            Template
          </label>
          {templates.length === 0 ? (
            <span className="text-sm text-[color:var(--muted)]">None saved yet.</span>
          ) : (
            <>
              <select
                id="budget-template"
                value={selected?.id ?? ""}
                onChange={(e) => setSelectedId(e.target.value)}
                className={fieldClass}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={buttonClass}
                disabled={pending || isLocked || !selected}
                title={isLocked ? "Unlock the month to load a template" : undefined}
                onClick={() => {
                  if (!selected || !confirm(`Load "${selected.name}" into this month? Amounts it covers will be replaced.`)) return;
                  run(() => applyTemplateToBudget(budgetId, selected.id), `Loaded "${selected.name}".`);
                }}
              >
                Load
              </button>
              <button
                type="button"
                className={`${buttonClass} text-[color:var(--status-critical)]`}
                disabled={pending || !selected}
                onClick={() => {
                  if (!selected || !confirm(`Delete the "${selected.name}" template? Months already using it keep their amounts.`)) return;
                  setSelectedId("");
                  run(() => removeBudgetTemplate(selected.id), `Deleted "${selected.name}".`);
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>

        <form
          className="flex min-w-0 flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const templateName = name.trim();
            const replacing = templates.some((t) => t.name === templateName);
            if (replacing && !confirm(`Replace the "${templateName}" template with this month's amounts?`)) return;
            run(async () => {
              await flushPendingEdits();
              const result = await saveBudgetTemplate(budgetId, templateName);
              if (!result.error) setName("");
              return result;
            }, `Saved "${templateName}".`);
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Template name"
            aria-label="Template name"
            maxLength={80}
            required
            className={`${fieldClass} w-44`}
          />
          <button type="submit" className={buttonClass} disabled={pending || !name.trim()}>
            Save as template
          </button>
        </form>

        <button
          type="button"
          className={`${buttonClass} ml-auto`}
          disabled={pending || isLocked}
          title={isLocked ? "Unlock the month to clear it" : undefined}
          onClick={() => {
            if (!confirm("Set every budgeted amount for this month to 0?")) return;
            run(() => clearBudget(budgetId), "Cleared this month.");
          }}
        >
          Clear month
        </button>
      </div>
      {message && (
        <p
          role="status"
          className={`mt-2 text-xs ${message.tone === "error" ? "text-[color:var(--status-critical)]" : "text-[color:var(--muted)]"}`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}

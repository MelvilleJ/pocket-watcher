"use client";

import { useRef, useState, useTransition } from "react";
import {
  applyTemplateToBudget,
  clearBudget,
  removeBudgetTemplate,
  saveBudgetTemplate,
} from "@/lib/actions/budgets";

type Template = { id: string; name: string; updatedAt: string; lineCount: number };
type Confirming = { id: string; action: "load" | "delete" } | "clear" | null;
type Status = { tone: "ok" | "error"; text: string } | null;

async function flushPendingEdits() {
  const pending: Promise<void>[] = [];
  window.dispatchEvent(new CustomEvent("budget-save-now", { detail: { pending } }));
  await Promise.all(pending);
}

function formatSaved(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function BudgetTemplates({
  budgetId,
  monthLabel,
  isLocked,
  templates,
}: {
  budgetId: string;
  monthLabel: string;
  isLocked: boolean;
  templates: Template[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [status, setStatus] = useState<Status>(null);
  const [pending, startTransition] = useTransition();

  const trimmedName = name.trim();
  const replacing = templates.some((t) => t.name === trimmedName);

  const open = () => {
    setConfirming(null);
    setStatus(null);
    dialogRef.current?.showModal();
  };
  const close = () => dialogRef.current?.close();

  const run = (task: () => Promise<{ error?: string }>, success: string, closeAfter = false) =>
    startTransition(async () => {
      const result = await task();
      setConfirming(null);
      if (result.error) return setStatus({ tone: "error", text: result.error });
      setStatus({ tone: "ok", text: success });
      if (closeAfter) close();
    });

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="rounded-md border border-black/15 px-3 py-1.5 text-sm font-medium dark:border-white/15"
      >
        Templates
      </button>

      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-labelledby="budget-templates-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="dashboard-content app-dialog-body">
          <div className="app-dialog-head">
            <div>
              <h2 id="budget-templates-title">Budget templates</h2>
              <p>Reuse a month&apos;s plan. Working on {monthLabel}.</p>
            </div>
            <button type="button" className="app-dialog-close" onClick={close} aria-label="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          {isLocked && <p className="tpl-notice">{monthLabel} is locked. Unlock it to load a template or clear it.</p>}

          <p className="tpl-label">Saved templates</p>
          {templates.length === 0 ? (
            <p className="tpl-empty">No templates yet. Save this month below to start one.</p>
          ) : (
            <ul className="tpl-list">
              {templates.map((t) => {
                const rowConfirm = confirming !== "clear" && confirming?.id === t.id ? confirming.action : null;
                return (
                  <li key={t.id} className={`tpl-row ${rowConfirm ? "is-confirming" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="tpl-name truncate">{t.name}</p>
                      <p className="tpl-meta">
                        {rowConfirm === "load"
                          ? `Replace ${monthLabel}'s amounts with this?`
                          : rowConfirm === "delete"
                            ? "Delete this template? Months using it keep their amounts."
                            : `${t.lineCount} lines · saved ${formatSaved(t.updatedAt)}`}
                      </p>
                    </div>
                    {rowConfirm ? (
                      <>
                        <button type="button" className="tpl-btn" onClick={() => setConfirming(null)} disabled={pending}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className={`tpl-btn ${rowConfirm === "delete" ? "tpl-btn-danger" : "tpl-btn-primary"}`}
                          disabled={pending}
                          onClick={() =>
                            rowConfirm === "load"
                              ? run(() => applyTemplateToBudget(budgetId, t.id), `Loaded "${t.name}".`, true)
                              : run(() => removeBudgetTemplate(t.id), `Deleted "${t.name}".`)
                          }
                        >
                          {rowConfirm === "load" ? "Load" : "Delete"}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="tpl-btn"
                          disabled={pending || isLocked}
                          onClick={() => setConfirming({ id: t.id, action: "load" })}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          className="tpl-icon-btn"
                          aria-label={`Delete ${t.name}`}
                          disabled={pending}
                          onClick={() => setConfirming({ id: t.id, action: "delete" })}
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <form
            className="mt-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!trimmedName) return;
              run(async () => {
                await flushPendingEdits();
                const result = await saveBudgetTemplate(budgetId, trimmedName);
                if (!result.error) setName("");
                return result;
              }, `Saved "${trimmedName}".`);
            }}
          >
            <label htmlFor="budget-template-name" className="tpl-label block">
              Save {monthLabel} as a template
            </label>
            <div className="flex gap-2">
              <input
                id="budget-template-name"
                className="tpl-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Template name, e.g. Regular month"
                maxLength={80}
                autoComplete="off"
              />
              <button type="submit" className="tpl-btn tpl-btn-primary" disabled={pending || !trimmedName}>
                {replacing ? "Replace" : "Save"}
              </button>
            </div>
            {replacing && <p className="tpl-hint">A template with this name exists. Saving replaces it.</p>}
          </form>

          {status && (
            <p role="status" className={`tpl-status ${status.tone === "error" ? "is-error" : ""}`}>
              {status.text}
            </p>
          )}

          <div className="tpl-footer">
            {confirming === "clear" ? (
              <>
                <span>Set every amount in {monthLabel} to 0?</span>
                <span className="flex gap-2">
                  <button type="button" className="tpl-btn" onClick={() => setConfirming(null)} disabled={pending}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="tpl-btn tpl-btn-danger"
                    disabled={pending}
                    onClick={() => run(() => clearBudget(budgetId), `Cleared ${monthLabel}.`, true)}
                  >
                    Clear month
                  </button>
                </span>
              </>
            ) : (
              <>
                <span>Start {monthLabel} from zero instead.</span>
                <button
                  type="button"
                  className="tpl-clear"
                  disabled={pending || isLocked}
                  onClick={() => setConfirming("clear")}
                >
                  Clear month
                </button>
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

"use client";

import { useState, useTransition } from "react";
import { sendMonthlyReportNow, setMonthlyReportEmail } from "@/lib/actions/reports";

const buttonClass =
  "inline-flex min-h-[38px] items-center rounded-md px-4 py-2 text-sm font-medium disabled:opacity-60";

export function MonthlyReportCard({ enabled, lastReport }: { enabled: boolean; lastReport: string | null }) {
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, startBusy] = useTransition();

  return (
    <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-zinc-950">
      <h2 className="mb-1 text-sm font-semibold text-zinc-700 dark:text-zinc-300">Monthly report</h2>
      <p className="mb-4 text-xs text-[color:var(--muted)]">
        An email with a written summary of last month&apos;s spending, sent once the month is over. It uses your AI
        model, so one has to be set up.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => startBusy(() => setMonthlyReportEmail(!enabled))}
          className={`${buttonClass} border border-black/15 dark:border-white/15`}
        >
          {enabled ? "Turn off" : "Turn on"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => startBusy(async () => setMessage(await sendMonthlyReportNow()))}
          className={buttonClass}
        >
          Send a test now
        </button>
        <span className={`text-sm ${enabled ? "text-[color:var(--status-good)]" : "text-[color:var(--muted)]"}`}>
          {busy ? "Working..." : enabled ? "On" : "Off"}
        </span>
      </div>

      {lastReport && <p className="mt-3 text-xs text-[color:var(--muted)]">Last report sent for {lastReport}.</p>}
      {message?.ok && <p className="mt-3 text-sm text-[color:var(--status-good)]">{message.ok}</p>}
      {message?.error && <p className="mt-3 text-sm text-red-600">{message.error}</p>}
    </section>
  );
}
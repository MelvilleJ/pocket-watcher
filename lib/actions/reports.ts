"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { APICallError } from "ai";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/dal";
import { describeAiError } from "@/lib/ai/model";
import { MONTH_NAMES } from "@/lib/utils/date";
import { previousPeriod, sendMonthlyReport } from "@/lib/reports/monthly";

export async function setMonthlyReportEmail(enabled: boolean) {
  const user = await requireUser();
  await db.update(users).set({ monthlyReportEmail: enabled, updatedAt: new Date() }).where(eq(users.id, user.id));
  revalidatePath("/dashboard/settings", "layout");
}

// Sends the report the scheduled job would have sent, without recording the month as done.
export async function sendMonthlyReportNow(): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  const period = previousPeriod();
  const label = `${MONTH_NAMES[period.month]} ${period.year}`;

  try {
    const outcome = await sendMonthlyReport(user.id, period, { force: true });
    if (outcome.status === "sent") return { ok: `Sent to ${user.email}.` };
    if (outcome.reason === "no AI") return { error: "Set up an AI model under Settings, AI first; the report is written by it." };
    if (outcome.reason === "nothing recorded") return { error: `Nothing was recorded in ${label}, so there's nothing to report.` };
    return { error: `The ${label} report couldn't be sent.` };
  } catch (error) {
    if (APICallError.isInstance(error)) return { error: describeAiError(error) };
    return { error: error instanceof Error ? error.message : "Couldn't send the report." };
  }
}
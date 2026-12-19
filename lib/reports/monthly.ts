import "server-only";
import { and, eq } from "drizzle-orm";
import { Output, generateText, type LanguageModel } from "ai";
import * as z from "zod";
import { db } from "@/lib/db";
import { monthlyReports, users } from "@/lib/db/schema";
import { getAvailableModel } from "@/lib/ai/model";
import { isEmailSendingConfigured, sendEmail } from "@/lib/email/sender";
import { getCategoryBreakdown, getMonthByMonthSummary } from "@/lib/queries/summary";
import { getAppOrigin } from "@/lib/push/keys";
import { MONTH_NAMES } from "@/lib/utils/date";

const TOP_CATEGORIES = 5;

export type ReportPeriod = { year: number; month: number };

export type ReportOutcome =
  | { status: "sent" }
  | { status: "skipped"; reason: "off" | "already sent" | "no AI" | "nothing recorded" };

const money = (value: number, currency: string) =>
  `${value < 0 ? "-" : ""}${currency}${Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function previousPeriod(now = new Date()): ReportPeriod {
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { year: start.getFullYear(), month: start.getMonth() };
}

export function periodOf(date: Date): ReportPeriod {
  return { year: date.getFullYear(), month: date.getMonth() };
}

async function alreadySent(userId: string, period: ReportPeriod) {
  const [row] = await db
    .select({ id: monthlyReports.id })
    .from(monthlyReports)
    .where(
      and(
        eq(monthlyReports.userId, userId),
        eq(monthlyReports.year, period.year),
        eq(monthlyReports.month, period.month)
      )
    )
    .limit(1);
  return Boolean(row);
}

const SummarySchema = z.object({
  summary: z
    .string()
    .describe("Two or three sentences about the month, written to the person in second person. Plain prose."),
  highlights: z
    .array(z.string())
    .max(3)
    .describe("Up to three short observations, one line each, naming the largest movements or changes."),
});

async function writeSummary(facts: {
  model: LanguageModel;
  monthLabel: string;
  currency: string;
  lines: string[];
}) {
  const { output } = await generateText({
    model: facts.model,
    timeout: 120_000,
    output: Output.object({ schema: SummarySchema }),
    system:
      "You write a short monthly money summary for a personal budgeting app. " +
      "Only use the figures given to you; never invent, estimate or recalculate amounts. " +
      "Be plain and specific. No headings, no bullet characters, no markdown, no emoji.",
    prompt: [
      `Write the summary section of the ${facts.monthLabel} report.`,
      `Currency: ${facts.currency}.`,
      "",
      ...facts.lines,
    ].join("\n"),
  });
  return output;
}

function renderEmail(options: {
  firstName: string;
  monthLabel: string;
  currency: string;
  current: { income: number; expenses: number; subscriptions: number; debtPayments: number; totalOut: number; net: number };
  previousNet: number | null;
  previousLabel: string;
  categories: { category: string; month: number }[];
  summary: z.infer<typeof SummarySchema> | null;
  appUrl: string | null;
}) {
  const { current, currency } = options;
  const lines = [
    `Hi ${options.firstName},`,
    "",
    `Here is how ${options.monthLabel} went.`,
    "",
    `Income: ${money(current.income, currency)}`,
    `Money out: ${money(current.totalOut, currency)}`,
    `  Spending: ${money(current.expenses, currency)}`,
    `  Subscriptions: ${money(current.subscriptions, currency)}`,
    `  Debt payments: ${money(current.debtPayments, currency)}`,
    `Net: ${money(current.net, currency)}`,
  ];

  if (options.previousNet !== null) {
    const change = current.net - options.previousNet;
    lines.push(
      `That is ${money(Math.abs(change), currency)} ${change >= 0 ? "more" : "less"} than ${options.previousLabel} (${money(options.previousNet, currency)}).`
    );
  }

  if (options.categories.length > 0) {
    lines.push("", "Where it went:");
    for (const row of options.categories) lines.push(`  ${row.category}: ${money(row.month, currency)}`);
  }

  if (options.summary) {
    lines.push("", options.summary.summary);
    if (options.summary.highlights.length > 0) {
      lines.push("", ...options.summary.highlights.map((h) => `- ${h}`));
    }
  }

  if (options.appUrl) lines.push("", `See the full month: ${options.appUrl}/dashboard`);
  lines.push("", "Pocket Watcher");

  return lines.join("\n");
}

// The sent row is written only after the mail is out, so a failed send can be retried; the unique index keeps
// two overlapping runs from both sending.
// `force` is the Settings test button: it sends even when the report is off or the month is already recorded,
// and leaves that record alone so the scheduled run still goes out.
export async function sendMonthlyReport(
  userId: string,
  period: ReportPeriod,
  { force = false }: { force?: boolean } = {}
): Promise<ReportOutcome> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return { status: "skipped", reason: "off" };
  if (!user.monthlyReportEmail && !force) return { status: "skipped", reason: "off" };
  if (!force && (await alreadySent(userId, period))) return { status: "skipped", reason: "already sent" };
  if (!isEmailSendingConfigured()) throw new Error("Email sending isn't set up on this server (SMTP_PASSWORD is missing).");

  const [months, categories] = await Promise.all([
    getMonthByMonthSummary(userId, period.year),
    getCategoryBreakdown(userId, period.year, period.month),
  ]);
  const current = months[period.month];
  const before =
    period.month > 0 ? months[period.month - 1] : (await getMonthByMonthSummary(userId, period.year - 1))[11];

  if (current.income === 0 && current.totalOut === 0) return { status: "skipped", reason: "nothing recorded" };

  const available = await getAvailableModel(userId);
  if (available.status !== "ok") return { status: "skipped", reason: "no AI" };

  const monthLabel = `${MONTH_NAMES[period.month]} ${period.year}`;
  const previousLabel = before ? `${MONTH_NAMES[before.month.getMonth()]} ${before.month.getFullYear()}` : "";
  const top = categories
    .filter((c) => c.month > 0)
    .sort((a, b) => b.month - a.month)
    .slice(0, TOP_CATEGORIES);

  const summary = await writeSummary({
    model: available.model,
    monthLabel,
    currency: user.currency,
    lines: [
      `Income: ${money(current.income, user.currency)}`,
      `Money out: ${money(current.totalOut, user.currency)} (spending ${money(current.expenses, user.currency)}, subscriptions ${money(current.subscriptions, user.currency)}, debt payments ${money(current.debtPayments, user.currency)})`,
      `Net: ${money(current.net, user.currency)}`,
      ...(before ? [`${previousLabel} net: ${money(before.net, user.currency)}`] : []),
      ...top.map((c) => `${c.category}: ${money(c.month, user.currency)}`),
    ],
  });

  await sendEmail({
    to: user.email,
    subject: `Your ${monthLabel} spending report`,
    text: renderEmail({
      firstName: user.name.split(" ")[0] || user.name,
      monthLabel,
      currency: user.currency,
      current,
      previousNet: before ? before.net : null,
      previousLabel,
      categories: top,
      summary,
      appUrl: await getAppOrigin(),
    }),
  });

  if (force) return { status: "sent" };

  await db
    .insert(monthlyReports)
    .values({ userId, year: period.year, month: period.month })
    .onConflictDoNothing({ target: [monthlyReports.userId, monthlyReports.year, monthlyReports.month] });

  return { status: "sent" };
}

export async function runMonthlyReports(period?: ReportPeriod) {
  const target = period ?? previousPeriod();
  const optedIn = await db.select({ id: users.id }).from(users).where(eq(users.monthlyReportEmail, true));

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const row of optedIn) {
    try {
      const outcome = await sendMonthlyReport(row.id, target);
      if (outcome.status === "sent") sent++;
      else skipped++;
    } catch {
      failed++;
    }
  }

  return { year: target.year, month: target.month, sent, skipped, failed };
}
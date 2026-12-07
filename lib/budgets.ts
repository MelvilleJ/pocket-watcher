import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { budgetLines, budgets, budgetTemplates } from "@/lib/db/schema";
import { recordAudit } from "@/lib/audit";
import { getExpenseCategories, getIncomeSources } from "@/lib/queries/lists";
import { getDebtsWithBalances } from "@/lib/queries/debts";
import { listSubscriptions } from "@/lib/queries/entries";
import { listGoalsForUser } from "@/lib/queries/goals";
import { getBudgetForPeriod } from "@/lib/queries/budgets";
import { getBudgetActuals } from "@/lib/queries/summary";
import { calcMonthlyCost } from "@/lib/finance/subscriptions";

type Source = "web" | "mobile";

type NewBudgetLine = {
  budgetId: string;
  kind: "income" | "expense" | "debt" | "goal" | "subscription";
  label: string;
  plannedAmount: string;
};

async function budgetableLines(userId: string, budgetId: string): Promise<NewBudgetLine[]> {
  const [categories, sources, debts, goals, subscriptions] = await Promise.all([
    getExpenseCategories(userId),
    getIncomeSources(userId),
    getDebtsWithBalances(userId),
    listGoalsForUser(userId),
    listSubscriptions(userId),
  ]);

  return [
    ...sources.map((s) => ({ budgetId, kind: "income" as const, label: s.name, plannedAmount: "0" })),
    ...categories.map((c) => ({ budgetId, kind: "expense" as const, label: c.name, plannedAmount: "0" })),
    ...debts
      .filter((d) => d.currentBalance > 0)
      .map((d) => ({ budgetId, kind: "debt" as const, label: d.name, plannedAmount: "0" })),
    ...goals
      .filter((goal) => Number(goal.currentSaved) < Number(goal.targetAmount))
      .map((goal) => ({
        budgetId,
        kind: "goal" as const,
        label: goal.name,
        plannedAmount: Number(goal.minMonthlyContribution).toFixed(2),
      })),
    ...subscriptions
      .filter((s) => s.status === "active")
      .map((s) => ({
        budgetId,
        kind: "subscription" as const,
        label: s.name,
        plannedAmount: calcMonthlyCost(s.billingCycle, Number(s.billedAmount)).toFixed(2),
      })),
  ];
}

async function backfillBudgetLines(userId: string, budgetId: string) {
  const lines = await budgetableLines(userId, budgetId);
  if (lines.length === 0) return;

  await db
    .insert(budgetLines)
    .values(lines)
    .onConflictDoNothing({ target: [budgetLines.budgetId, budgetLines.kind, budgetLines.label] });
}

export async function syncBudgetLinesForUser(userId: string) {
  const unlockedBudgets = await db
    .select({ id: budgets.id })
    .from(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.status, "draft")));

  for (const budget of unlockedBudgets) {
    await backfillBudgetLines(userId, budget.id);
  }
}

export async function ensureDraftBudgetForUser(userId: string, year: number, month: number, source: Source = "web") {
  const [existing] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.year, year), eq(budgets.month, month)))
    .limit(1);

  if (existing) {
    if (existing.status === "draft") {
      await backfillBudgetLines(userId, existing.id);
    }
    return existing.id;
  }

  const [budget] = await db.insert(budgets).values({ userId, year, month }).returning();
  await backfillBudgetLines(userId, budget.id);
  await recordAudit({ userId, entityType: "budget", entityId: budget.id, action: "create", after: budget, source });

  return budget.id;
}

export async function setBudgetLinePlanned(userId: string, lineId: string, amount: number) {
  const [line] = await db
    .select({ line: budgetLines, budget: budgets })
    .from(budgetLines)
    .innerJoin(budgets, eq(budgetLines.budgetId, budgets.id))
    .where(and(eq(budgetLines.id, lineId), eq(budgets.userId, userId)))
    .limit(1);

  if (!line || line.budget.status === "locked") return false;

  await db
    .update(budgetLines)
    .set({ plannedAmount: amount.toFixed(2), updatedAt: new Date() })
    .where(eq(budgetLines.id, lineId));

  return true;
}

export async function setBudgetLocked(userId: string, budgetId: string, locked: boolean, source: Source = "web") {
  const [existing] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)))
    .limit(1);

  const targetStatus = locked ? "locked" : "draft";
  if (!existing || existing.status === targetStatus) return false;

  const [updated] = await db
    .update(budgets)
    .set({ status: targetStatus, lockedAt: locked ? new Date() : null, updatedAt: new Date() })
    .where(eq(budgets.id, budgetId))
    .returning();

  await recordAudit({
    userId,
    entityType: "budget",
    entityId: budgetId,
    action: "update",
    before: existing,
    after: updated,
    source,
  });

  return true;
}

async function getDraftBudget(userId: string, budgetId: string) {
  const [budget] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId), eq(budgets.status, "draft")))
    .limit(1);
  return budget ?? null;
}

export async function listBudgetTemplates(userId: string) {
  return db
    .select({
      id: budgetTemplates.id,
      name: budgetTemplates.name,
      updatedAt: budgetTemplates.updatedAt,
      lineCount: sql<number>`jsonb_array_length(${budgetTemplates.lines})`.mapWith(Number),
    })
    .from(budgetTemplates)
    .where(eq(budgetTemplates.userId, userId))
    .orderBy(asc(budgetTemplates.name));
}

// Saving under an existing name replaces that template, so a template can be updated from any month.
export async function saveBudgetAsTemplate(userId: string, budgetId: string, name: string) {
  const [budget] = await db
    .select({ id: budgets.id })
    .from(budgets)
    .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)))
    .limit(1);
  if (!budget) return false;

  const lines = await db
    .select({ kind: budgetLines.kind, label: budgetLines.label, plannedAmount: budgetLines.plannedAmount })
    .from(budgetLines)
    .where(eq(budgetLines.budgetId, budget.id));

  const [row] = await db
    .insert(budgetTemplates)
    .values({ userId, name, lines })
    .onConflictDoUpdate({
      target: [budgetTemplates.userId, budgetTemplates.name],
      set: { lines, updatedAt: new Date() },
    })
    .returning();
  await recordAudit({ userId, entityType: "budget_template", entityId: row.id, action: "create", after: row });
  return true;
}

export async function applyBudgetTemplate(userId: string, budgetId: string, templateId: string) {
  const budget = await getDraftBudget(userId, budgetId);
  if (!budget) return false;
  const [template] = await db
    .select()
    .from(budgetTemplates)
    .where(and(eq(budgetTemplates.id, templateId), eq(budgetTemplates.userId, userId)))
    .limit(1);
  if (!template) return false;

  // A subscription's price may have changed since the template was saved, so only whether it was paid carries over.
  const subscriptions = await listSubscriptions(userId);
  const monthlyCost = new Map(subscriptions.map((sub) => [sub.name, calcMonthlyCost(sub.billingCycle, Number(sub.billedAmount))]));
  const amountFor = (line: (typeof template.lines)[number]) =>
    line.kind === "subscription" && Number(line.plannedAmount) > 0
      ? (monthlyCost.get(line.label) ?? Number(line.plannedAmount)).toFixed(2)
      : line.plannedAmount;

  const before = await db.select().from(budgetLines).where(eq(budgetLines.budgetId, budget.id));
  const existing = new Set(before.map((l) => `${l.kind}:${l.label}`));
  const now = new Date();

  await db.transaction(async (tx) => {
    for (const line of template.lines) {
      if (!existing.has(`${line.kind}:${line.label}`)) continue;
      await tx
        .update(budgetLines)
        .set({ plannedAmount: amountFor(line), updatedAt: now })
        .where(and(eq(budgetLines.budgetId, budget.id), eq(budgetLines.kind, line.kind), eq(budgetLines.label, line.label)));
    }
    await tx.update(budgets).set({ updatedAt: now }).where(eq(budgets.id, budget.id));
  });

  await recordAudit({
    userId,
    entityType: "budget",
    entityId: budget.id,
    action: "update",
    before: { lines: before },
    after: { appliedTemplate: template.name },
  });
  return true;
}

export async function clearBudgetPlan(userId: string, budgetId: string) {
  const budget = await getDraftBudget(userId, budgetId);
  if (!budget) return false;

  const before = await db.select().from(budgetLines).where(eq(budgetLines.budgetId, budget.id));
  const now = new Date();
  await db.update(budgetLines).set({ plannedAmount: "0", updatedAt: now }).where(eq(budgetLines.budgetId, budget.id));
  await db.update(budgets).set({ updatedAt: now }).where(eq(budgets.id, budget.id));
  await recordAudit({ userId, entityType: "budget", entityId: budget.id, action: "update", before: { lines: before }, after: { cleared: true } });
  return true;
}

export async function deleteBudgetTemplate(userId: string, templateId: string) {
  const [row] = await db
    .delete(budgetTemplates)
    .where(and(eq(budgetTemplates.id, templateId), eq(budgetTemplates.userId, userId)))
    .returning();
  if (!row) return false;
  await recordAudit({ userId, entityType: "budget_template", entityId: row.id, action: "delete", before: row });
  return true;
}

export type BudgetViewLine = {
  id: string;
  label: string;
  plannedAmount: number;
  actual: number;
  monthlyCost?: number;
};

export async function getBudgetView(userId: string, year: number, monthIndex: number, source: Source = "web") {
  const month = monthIndex + 1;
  await ensureDraftBudgetForUser(userId, year, month, source);

  const [data, actuals, subscriptions, debts, goals] = await Promise.all([
    getBudgetForPeriod(userId, year, month),
    getBudgetActuals(userId, year, monthIndex),
    listSubscriptions(userId),
    getDebtsWithBalances(userId),
    listGoalsForUser(userId),
  ]);
  if (!data) return null;

  const { budget, lines } = data;
  const isLocked = budget.status === "locked";
  const { incomeBySource, expenseByCategory, subscriptionByName, debtPaymentsByName, goalPaymentsByName } = actuals;

  const activeDebtNames = new Set(debts.map((debt) => debt.name));
  const activeGoalNames = new Set(goals.map((goal) => goal.name));
  const activeSubscriptionNames = new Set(subscriptions.filter((s) => s.status === "active").map((s) => s.name));
  const subscriptionMonthlyCostByName = new Map(
    subscriptions.map((s) => [s.name, calcMonthlyCost(s.billingCycle, Number(s.billedAmount))])
  );

  const toView = (kind: string, actualByLabel: Map<string, number>, keep: (label: string) => boolean = () => true) =>
    lines
      .filter((l) => l.kind === kind && keep(l.label))
      .map((l) => ({
        id: l.id,
        label: l.label,
        plannedAmount: Number(l.plannedAmount),
        actual: actualByLabel.get(l.label) ?? 0,
      }));

  const income = toView("income", incomeBySource);
  const expenses = toView("expense", expenseByCategory);
  const debtLines = toView("debt", debtPaymentsByName, (label) => activeDebtNames.has(label));
  const goalLines = toView("goal", goalPaymentsByName, (label) => activeGoalNames.has(label));
  const subscriptionLines: BudgetViewLine[] = toView(
    "subscription",
    subscriptionByName,
    (label) => isLocked || activeSubscriptionNames.has(label)
  ).map((l) => ({ ...l, monthlyCost: subscriptionMonthlyCostByName.get(l.label) ?? l.plannedAmount }));

  const sumPlanned = (rows: BudgetViewLine[]) => rows.reduce((s, l) => s + l.plannedAmount, 0);
  const sumActual = (byLabel: Map<string, number>) => Array.from(byLabel.values()).reduce((s, v) => s + v, 0);

  return {
    budget: { id: budget.id, year, monthIndex, status: budget.status, isLocked, revision: budget.updatedAt.getTime() },
    lines: { income, expenses, subscriptions: subscriptionLines, debts: debtLines, goals: goalLines },
    totals: {
      plannedIncome: sumPlanned(income),
      plannedExpense: sumPlanned(expenses),
      plannedSubscriptions: sumPlanned(subscriptionLines),
      plannedDebt: sumPlanned(debtLines),
      plannedGoals: sumPlanned(goalLines),
      actualIncome: sumActual(incomeBySource),
      actualExpense: sumActual(expenseByCategory),
      actualSubscriptions: sumActual(subscriptionByName),
      actualDebt: sumActual(debtPaymentsByName),
      actualGoals: sumActual(goalPaymentsByName),
    },
  };
}

export type BudgetView = NonNullable<Awaited<ReturnType<typeof getBudgetView>>>;

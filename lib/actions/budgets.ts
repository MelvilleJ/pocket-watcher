"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import {
  applyBudgetTemplate,
  clearBudgetPlan,
  deleteBudgetTemplate,
  saveBudgetAsTemplate,
  setBudgetLinePlanned,
  setBudgetLocked,
} from "@/lib/budgets";

export async function updateBudgetLine(formData: FormData) {
  const user = await requireUser();
  const lineId = String(formData.get("lineId"));
  const amount = Number(formData.get("plannedAmount"));

  if (!lineId || !Number.isFinite(amount)) return;

  if (await setBudgetLinePlanned(user.id, lineId, amount)) revalidatePath("/dashboard/budget");
}

export async function lockBudget(budgetId: string) {
  const user = await requireUser();
  if (await setBudgetLocked(user.id, budgetId, true)) revalidatePath("/dashboard/budget");
}

export async function unlockBudget(budgetId: string) {
  const user = await requireUser();
  if (await setBudgetLocked(user.id, budgetId, false)) revalidatePath("/dashboard/budget");
}

export async function saveBudgetTemplate(budgetId: string, name: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const trimmed = name.trim();
  if (!trimmed) return { error: "Give the template a name." };
  if (trimmed.length > 80) return { error: "Keep the name under 80 characters." };
  if (!(await saveBudgetAsTemplate(user.id, budgetId, trimmed))) return { error: "Budget not found." };
  revalidatePath("/dashboard/budget");
  return {};
}

export async function applyTemplateToBudget(budgetId: string, templateId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!(await applyBudgetTemplate(user.id, budgetId, templateId))) {
    return { error: "Couldn't apply it. Unlock the month first." };
  }
  revalidatePath("/dashboard/budget");
  return {};
}

export async function clearBudget(budgetId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!(await clearBudgetPlan(user.id, budgetId))) return { error: "Unlock the month first." };
  revalidatePath("/dashboard/budget");
  return {};
}

export async function removeBudgetTemplate(templateId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!(await deleteBudgetTemplate(user.id, templateId))) return { error: "Template not found." };
  revalidatePath("/dashboard/budget");
  return {};
}

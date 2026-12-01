import { supabase } from '../lib/supabase';
import { getBaseCurrency } from './userPrefs';
import { listRates } from './rates';
import { normalizeItem } from './budget';
import { todayISO } from '../utils/date';
import type { Bucket, CategoryWithItems, Goal, HistoryInput, LineItem } from '../types';

const COLUMNS = 'id, name, icon, target_amount, display_order';

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not authenticated');
  return data.user.id;
}

function normalizeGoal(raw: Record<string, unknown>): Goal {
  return {
    id: raw.id as number,
    name: raw.name as string,
    icon: raw.icon as string,
    // PostgREST returns numeric columns as strings.
    targetAmount: Number(raw.target_amount),
    displayOrder: raw.display_order as number,
  };
}

export async function listGoals(): Promise<Goal[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('goals')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('display_order');
  if (error) throw error;
  return (data ?? []).map((r) => normalizeGoal(r as Record<string, unknown>));
}

export async function addGoal(input: {
  name: string;
  icon?: string;
  targetAmount: number;
}): Promise<Goal> {
  const userId = await currentUserId();
  const existing = await listGoals();
  const nextOrder = existing.reduce((max, g) => Math.max(max, g.displayOrder), 0) + 1;

  const { data, error } = await supabase
    .from('goals')
    .insert({
      user_id: userId,
      name: input.name,
      icon: input.icon ?? '🎯',
      target_amount: input.targetAmount,
      display_order: nextOrder,
    })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return normalizeGoal(data as Record<string, unknown>);
}

export async function updateGoal(
  id: number,
  patch: Partial<{ name: string; icon: string; targetAmount: number }>,
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.icon !== undefined) row.icon = patch.icon;
  if (patch.targetAmount !== undefined) row.target_amount = patch.targetAmount;
  const { error } = await supabase.from('goals').update(row).eq('id', id);
  if (error) throw error;
}

export async function deleteGoal(id: number): Promise<void> {
  const { error } = await supabase.from('goals').delete().eq('id', id);
  if (error) throw error;
}

/** Per-month budgets across a range, for rule-history views. Months ascending. */
export async function getRuleHistory(
  startMonth: string,
  throughMonth: string,
): Promise<HistoryInput> {
  const userId = await currentUserId();

  const { data: income, error: incomeErr } = await supabase
    .from('income')
    .select('period_month, projected, actual')
    .eq('user_id', userId)
    .gte('period_month', startMonth)
    .lte('period_month', throughMonth);
  if (incomeErr) throw incomeErr;

  const { data: categories, error: catErr } = await supabase
    .from('categories')
    .select('id, name, display_order, icon, bucket')
    .eq('user_id', userId)
    .order('display_order');
  if (catErr) throw catErr;

  const { data: items, error: itemsErr } = await supabase
    .from('line_items')
    .select(
      'id, category_id, name, period_month, projected, actual, paid_on, due_on, currency, rate_units_per_usd, goal_id',
    )
    .eq('user_id', userId)
    .gte('period_month', startMonth)
    .lte('period_month', throughMonth)
    .order('created_at');
  if (itemsErr) throw itemsErr;

  const base = await getBaseCurrency();
  const rates = await listRates();
  const today = todayISO();

  const incomeByMonth = new Map<string, { projected: number; actual: number }>();
  for (const r of income ?? []) {
    incomeByMonth.set(r.period_month as string, {
      projected: Number(r.projected),
      actual: Number(r.actual),
    });
  }

  const itemsByMonth = new Map<string, Map<number, LineItem[]>>();
  for (const raw of items ?? []) {
    const row = raw as Record<string, unknown>;
    const month = row.period_month as string;
    const item = normalizeItem(row, base, rates, today);
    const byCategory = itemsByMonth.get(month) ?? new Map<number, LineItem[]>();
    const list = byCategory.get(item.category_id) ?? [];
    list.push(item);
    byCategory.set(item.category_id, list);
    itemsByMonth.set(month, byCategory);
  }

  const months = [...new Set([...incomeByMonth.keys(), ...itemsByMonth.keys()])].sort();
  return {
    months: months.map((month) => ({
      month,
      income: incomeByMonth.get(month) ?? { projected: 0, actual: 0 },
      categories: (categories ?? []).map(
        (c): CategoryWithItems => ({
          id: c.id,
          name: c.name,
          display_order: c.display_order,
          icon: c.icon,
          bucket: (c.bucket as Bucket | null) ?? null,
          items: itemsByMonth.get(month)?.get(c.id) ?? [],
        }),
      ),
    })),
  };
}

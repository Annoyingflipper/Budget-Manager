import { supabase } from '../lib/supabase';
import { getBaseCurrency } from './userPrefs';
import { listRates } from './rates';
import { normalizeItem } from './budget';
import { listGoals, COLUMNS, currentUserId, normalizeGoal } from './goals';
import { todayISO } from '../utils/date';
import type { Bucket, CategoryWithItems, Goal, HistoryInput, LineItem } from '../types';

// Goals-page-only writes and history. Kept apart from goals.ts (which App
// imports for listGoals) so this code lands in the lazy Goals chunk.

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

// PostgREST caps a response at max_rows (1000), silently. Page explicitly so
// a long history can never drop its newest rows.
const PAGE_SIZE = 1000;

async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) return all;
  }
}

/** Per-month budgets across a range, for rule-history views. Months ascending. */
export async function getRuleHistory(
  startMonth: string,
  throughMonth: string,
): Promise<HistoryInput> {
  const userId = await currentUserId();

  const income = await fetchAll((from, to) =>
    supabase
      .from('income')
      .select('period_month, projected, actual')
      .eq('user_id', userId)
      .gte('period_month', startMonth)
      .lte('period_month', throughMonth)
      .order('period_month')
      .range(from, to),
  );

  const { data: categories, error: catErr } = await supabase
    .from('categories')
    .select('id, name, display_order, icon, bucket')
    .eq('user_id', userId)
    .order('display_order');
  if (catErr) throw catErr;

  // created_at alone is not unique, so id breaks ties and keeps pages stable.
  const items = await fetchAll((from, to) =>
    supabase
      .from('line_items')
      .select(
        'id, category_id, name, period_month, projected, actual, paid_on, due_on, currency, rate_units_per_usd, goal_id',
      )
      .eq('user_id', userId)
      .gte('period_month', startMonth)
      .lte('period_month', throughMonth)
      .order('created_at')
      .order('id')
      .range(from, to),
  );

  const base = await getBaseCurrency();
  const rates = await listRates();
  const today = todayISO();

  const incomeByMonth = new Map<string, { projected: number; actual: number }>();
  for (const r of income) {
    incomeByMonth.set(r.period_month as string, {
      projected: Number(r.projected),
      actual: Number(r.actual),
    });
  }

  const itemsByMonth = new Map<string, Map<number, LineItem[]>>();
  for (const raw of items) {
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

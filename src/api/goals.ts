import { supabase } from '../lib/supabase';
import type { Goal } from '../types';

export const COLUMNS = 'id, name, icon, target_amount, display_order';

export async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not authenticated');
  return data.user.id;
}

export function normalizeGoal(raw: Record<string, unknown>): Goal {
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

import { supabase } from '../lib/supabase';
import { formatMonth } from '../utils/month';

export type RulePcts = { needs: number; wants: number; savings: number };
export type RuleSettingsRow = RulePcts & { effectiveMonth: string };

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not authenticated');
  return data.user.id;
}

/** Every saved split, oldest first. A month uses the latest row at or before it. */
export async function listRuleSettings(): Promise<RuleSettingsRow[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('budget_rule_settings')
    .select('effective_month, needs_pct, wants_pct, savings_pct')
    .eq('user_id', userId)
    .order('effective_month');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    effectiveMonth: r.effective_month as string,
    needs: Number(r.needs_pct),
    wants: Number(r.wants_pct),
    savings: Number(r.savings_pct),
  }));
}

/** Saves the split effective from the current month; earlier months keep theirs. */
export async function saveRulePcts(p: RulePcts): Promise<void> {
  const userId = await currentUserId();
  const { error } = await supabase.from('budget_rule_settings').upsert(
    {
      user_id: userId,
      effective_month: formatMonth(new Date()),
      needs_pct: p.needs,
      wants_pct: p.wants,
      savings_pct: p.savings,
    },
    { onConflict: 'user_id,effective_month' },
  );
  if (error) throw error;
}

export async function getRuleStartMonth(): Promise<string | null> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('user_preferences')
    .select('rule_start_month')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data?.rule_start_month as string | null) ?? null;
}

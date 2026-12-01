import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const calls: Array<{ kind: string; args: unknown[] }> = [];
const fromMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
    from: (...args: unknown[]) => { calls.push({ kind: 'from', args }); return fromMock(...args); },
  },
}));

import { listRuleSettings, saveRulePcts, getRuleStartMonth } from './budgetRule';

beforeEach(() => {
  calls.length = 0;
  fromMock.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T12:00:00'));
});
afterEach(() => vi.useRealTimers());

describe('api/budgetRule', () => {
  it('saveRulePcts upserts the current month with onConflict user_id,effective_month', async () => {
    fromMock.mockImplementation(() => ({
      upsert: (...args: unknown[]) => {
        calls.push({ kind: 'upsert', args });
        return Promise.resolve({ error: null });
      },
    }));
    await saveRulePcts({ needs: 60, wants: 20, savings: 20 });
    expect(calls).toContainEqual({ kind: 'from', args: ['budget_rule_settings'] });
    const up = calls.find((c) => c.kind === 'upsert');
    expect(up?.args[0]).toEqual({
      user_id: 'user-1',
      effective_month: '2026-12-01',
      needs_pct: 60,
      wants_pct: 20,
      savings_pct: 20,
    });
    expect(up?.args[1]).toEqual({ onConflict: 'user_id,effective_month' });
  });

  it('saveRulePcts throws on error', async () => {
    fromMock.mockImplementation(() => ({
      upsert: () => Promise.resolve({ error: { message: 'nope' } }),
    }));
    await expect(saveRulePcts({ needs: 50, wants: 30, savings: 20 })).rejects.toEqual({ message: 'nope' });
  });

  it('listRuleSettings maps snake_case to RuleSettingsRow, ordered by effective_month', async () => {
    fromMock.mockImplementation(() => ({
      select: (...args: unknown[]) => {
        calls.push({ kind: 'select', args });
        return {
          eq: () => ({
            order: (...a: unknown[]) => {
              calls.push({ kind: 'order', args: a });
              return Promise.resolve({
                data: [{ effective_month: '2026-12-01', needs_pct: 50, wants_pct: 30, savings_pct: 20 }],
                error: null,
              });
            },
          }),
        };
      },
    }));
    expect(await listRuleSettings()).toEqual([
      { effectiveMonth: '2026-12-01', needs: 50, wants: 30, savings: 20 },
    ]);
    expect(calls.find((c) => c.kind === 'order')?.args[0]).toBe('effective_month');
  });

  it('getRuleStartMonth returns the stored month, or null when there is no row', async () => {
    fromMock.mockImplementation(() => ({
      select: () => ({ eq: () => ({ maybeSingle: () =>
        Promise.resolve({ data: { rule_start_month: '2026-12-01' }, error: null }) }) }),
    }));
    expect(await getRuleStartMonth()).toBe('2026-12-01');
    fromMock.mockImplementation(() => ({
      select: () => ({ eq: () => ({ maybeSingle: () =>
        Promise.resolve({ data: null, error: null }) }) }),
    }));
    expect(await getRuleStartMonth()).toBeNull();
  });
});

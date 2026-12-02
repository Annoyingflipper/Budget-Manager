import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = { table: string; kind: string; args: unknown[] };
const calls: Call[] = [];
let tables: Record<string, unknown> = {};
let singleData: unknown = null;

// A thenable chain: every method records itself and returns the chain, and
// awaiting the chain (or calling single) resolves the table's fixture.
function builder(table: string) {
  const chain: Record<string, unknown> = {};
  let window: [number, number] | null = null;
  for (const m of ['select', 'eq', 'gte', 'lte', 'insert', 'update', 'delete', 'order']) {
    chain[m] = (...args: unknown[]) => {
      calls.push({ table, kind: m, args });
      return chain;
    };
  }
  // PostgREST range is inclusive on both ends.
  chain.range = (from: number, to: number) => {
    calls.push({ table, kind: 'range', args: [from, to] });
    window = [from, to];
    return chain;
  };
  chain.single = () => {
    calls.push({ table, kind: 'single', args: [] });
    return Promise.resolve({ data: singleData, error: null });
  };
  chain.then = (resolve: (v: unknown) => unknown) => {
    const rows = (tables[table] as unknown[] | undefined) ?? [];
    resolve({ data: window ? rows.slice(window[0], window[1] + 1) : rows, error: null });
  };
  return chain;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
    from: (table: string) => builder(table),
  },
}));
vi.mock('./userPrefs', () => ({ getBaseCurrency: () => Promise.resolve('USD') }));
vi.mock('./rates', () => ({ listRates: () => Promise.resolve([]) }));

import { listGoals } from './goals';
import { addGoal, updateGoal, deleteGoal, getRuleHistory } from './goalsAdmin';

beforeEach(() => {
  calls.length = 0;
  tables = {};
  singleData = null;
});

const q = (table: string, kind: string) =>
  calls.filter((c) => c.table === table && c.kind === kind);

describe('api/goals', () => {
  it('listGoals scopes to the user, orders, and coerces numerics', async () => {
    tables.goals = [
      { id: 1, name: 'Emergency', icon: '🛟', target_amount: '6000.50', display_order: 1 },
    ];
    const result = await listGoals();
    expect(q('goals', 'eq')[0].args).toEqual(['user_id', 'user-1']);
    expect(q('goals', 'order')[0].args[0]).toBe('display_order');
    expect(result).toEqual([
      { id: 1, name: 'Emergency', icon: '🛟', targetAmount: 6000.5, displayOrder: 1 },
    ]);
  });

  it('addGoal appends at max+1, defaults icon, and maps the returned row', async () => {
    tables.goals = [
      { id: 1, name: 'A', icon: '🎯', target_amount: '1', display_order: 1 },
      { id: 2, name: 'B', icon: '🎯', target_amount: '1', display_order: 4 },
    ];
    singleData = { id: 3, name: 'New', icon: '🎯', target_amount: '900', display_order: 5 };
    const result = await addGoal({ name: 'New', targetAmount: 900 });
    expect(q('goals', 'insert')[0].args[0]).toEqual({
      user_id: 'user-1',
      name: 'New',
      icon: '🎯',
      target_amount: 900,
      display_order: 5,
    });
    expect(result.targetAmount).toBe(900);
    expect(result.displayOrder).toBe(5);
  });

  it('updateGoal maps targetAmount to target_amount and only sends given fields', async () => {
    await updateGoal(7, { targetAmount: 50 });
    expect(q('goals', 'update')[0].args[0]).toEqual({ target_amount: 50 });
    expect(q('goals', 'eq')[0].args).toEqual(['id', 7]);
  });

  it('deleteGoal deletes by id', async () => {
    await deleteGoal(7);
    expect(q('goals', 'delete')).toHaveLength(1);
    expect(q('goals', 'eq')[0].args).toEqual(['id', 7]);
  });
});

describe('api/goals getRuleHistory', () => {
  const cat = { id: 1, name: 'Rent', display_order: 1, icon: '🏠', bucket: 'needs' };
  const item = (id: number, month: string, actual = '10') => ({
    id, category_id: 1, name: `i${id}`, projected: '10', actual, period_month: month,
    paid_on: null, due_on: null, currency: null, rate_units_per_usd: null, goal_id: null,
  });

  it('bounds income and line_items with gte/lte and queries categories once', async () => {
    await getRuleHistory('2026-08-01', '2026-10-01');
    for (const t of ['income', 'line_items']) {
      expect(q(t, 'gte')[0].args).toEqual(['period_month', '2026-08-01']);
      expect(q(t, 'lte')[0].args).toEqual(['period_month', '2026-10-01']);
    }
    expect(q('categories', 'select')).toHaveLength(1);
    expect(String(q('categories', 'select')[0].args[0])).toContain('bucket');
  });

  it('returns months ascending, including income-only and items-only months', async () => {
    tables.categories = [cat];
    tables.income = [
      { period_month: '2026-10-01', projected: '100', actual: '90' },
      { period_month: '2026-08-01', projected: '50', actual: '40' },
    ];
    tables.line_items = [item(1, '2026-09-01', '25'), item(2, '2026-10-01')];
    const { months } = await getRuleHistory('2026-08-01', '2026-10-01');
    expect(months.map((m) => m.month)).toEqual(['2026-08-01', '2026-09-01', '2026-10-01']);
    // income-only month: categories present, no items
    expect(months[0].income).toEqual({ projected: 50, actual: 40 });
    expect(months[0].categories[0].items).toEqual([]);
    expect(months[0].categories[0].bucket).toBe('needs');
    // items-only month: income zeroed
    expect(months[1].income).toEqual({ projected: 0, actual: 0 });
    expect(months[1].categories[0].items[0].baseActual).toBe(25);
    expect(months[2].categories[0].items.map((i) => i.id)).toEqual([2]);
  });

  it('pages line_items past the 1000-row default instead of silently capping', async () => {
    tables.categories = [cat];
    tables.line_items = Array.from({ length: 1005 }, (_, i) => item(i + 1, '2026-09-01'));
    const { months } = await getRuleHistory('2026-08-01', '2026-10-01');
    expect(months[0].categories[0].items).toHaveLength(1005);
    expect(q('line_items', 'range').map((c) => c.args)).toEqual([[0, 999], [1000, 1999]]);
    // Deterministic paging needs a unique tiebreaker after created_at.
    expect(q('line_items', 'order').map((c) => c.args[0])).toEqual(['created_at', 'id', 'created_at', 'id']);
  });

  it('pages income the same way', async () => {
    tables.categories = [cat];
    tables.income = Array.from({ length: 1002 }, (_, i) => ({
      period_month: `m${String(i).padStart(4, '0')}`, projected: '1', actual: '1',
    }));
    const { months } = await getRuleHistory('2026-08-01', '2026-10-01');
    expect(months).toHaveLength(1002);
    expect(q('income', 'range').map((c) => c.args)).toEqual([[0, 999], [1000, 1999]]);
    expect(q('income', 'order')[0].args[0]).toBe('period_month');
  });

  it('asks for a second page after an exactly full page, then stops on an empty one', async () => {
    tables.categories = [cat];
    tables.line_items = Array.from({ length: 1000 }, (_, i) => item(i + 1, '2026-09-01'));
    await getRuleHistory('2026-08-01', '2026-10-01');
    expect(q('line_items', 'range')).toHaveLength(2);
  });

  it('returns no months when nothing is in range', async () => {
    tables.categories = [cat];
    expect((await getRuleHistory('2026-08-01', '2026-10-01')).months).toEqual([]);
  });
});

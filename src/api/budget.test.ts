import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = { kind: string; args: unknown[] };
const calls: Call[] = [];

function builder(terminalData: unknown = []) {
  const chain: Record<string, unknown> = {};
  const proxy: Record<string, unknown> = chain;
  const methods = ['select', 'eq', 'order', 'single', 'maybeSingle', 'update'];
  for (const m of methods) {
    chain[m] = (...args: unknown[]) => {
      calls.push({ kind: m, args });
      if (m === 'single' || m === 'maybeSingle') {
        return Promise.resolve({ data: terminalData, error: null });
      }
      return proxy;
    };
  }
  return proxy;
}

const fromMock = vi.fn();
const rpcMock = vi.fn();

const removeAttachmentsForItems = vi.fn();
vi.mock('./attachments', () => ({
  removeAttachmentsForItems: (...a: unknown[]) => removeAttachmentsForItems(...a),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
    from: (...args: unknown[]) => { calls.push({ kind: 'from', args }); return fromMock(...args); },
    rpc: (...args: unknown[]) => { calls.push({ kind: 'rpc', args }); return rpcMock(...args); },
  },
}));

import {
  getBudget, listMonths, rolloverMonth, getExportRows, deleteMonth, updateLineItem, deleteLineItem,
} from './budget';

beforeEach(() => {
  calls.length = 0;
  fromMock.mockReset();
  rpcMock.mockReset();
  removeAttachmentsForItems.mockReset();
  removeAttachmentsForItems.mockResolvedValue(undefined);
});

/** deleteMonth now looks up the month's line-item ids before calling the RPC. */
function mockMonthItems(ids: number[]) {
  fromMock.mockImplementation(() => {
    const chain: Record<string, unknown> = {};
    chain.select = (...args: unknown[]) => { calls.push({ kind: 'select', args }); return chain; };
    chain.eq = (...args: unknown[]) => {
      calls.push({ kind: 'eq', args });
      // second .eq resolves the query
      return calls.filter((c) => c.kind === 'eq').length >= 2
        ? Promise.resolve({ data: ids.map((id) => ({ id })), error: null })
        : chain;
    };
    return chain;
  });
}

describe('api/budget', () => {
  it('getBudget filters income and line_items by period_month', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'income') return builder({ projected: 0, actual: 0 });
      if (table === 'categories') {
        const b = builder([]);
        (b as { order: (...a: unknown[]) => unknown }).order = (...args: unknown[]) => {
          calls.push({ kind: 'order', args });
          return Promise.resolve({ data: [], error: null });
        };
        return b;
      }
      if (table === 'line_items') {
        const b = builder([]);
        (b as { order: (...a: unknown[]) => unknown }).order = (...args: unknown[]) => {
          calls.push({ kind: 'order', args });
          return Promise.resolve({ data: [], error: null });
        };
        return b;
      }
      return builder();
    });

    await getBudget('2026-06-01');

    const eqCalls = calls.filter((c) => c.kind === 'eq');
    expect(eqCalls).toContainEqual({ kind: 'eq', args: ['period_month', '2026-06-01'] });
    expect(eqCalls.filter((c) => c.args[0] === 'period_month').length).toBe(2);
  });

  it('rolloverMonth issues the rollover_month RPC with the right args', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });
    await rolloverMonth('2026-06-01', '2026-07-01');
    expect(calls.find((c) => c.kind === 'rpc')).toEqual({
      kind: 'rpc',
      args: ['rollover_month', { from_month: '2026-06-01', to_month: '2026-07-01' }],
    });
  });

  it('listMonths returns distinct period_month strings sorted descending', async () => {
    fromMock.mockImplementation((table: string) => {
      const b = builder();
      (b as { order: (...a: unknown[]) => unknown }).order = () =>
        Promise.resolve({
          data: table === 'income'
            ? [{ period_month: '2026-06-01' }]
            : [{ period_month: '2026-06-01' }, { period_month: '2026-05-01' }],
          error: null,
        });
      return b;
    });
    const months = await listMonths();
    expect(months).toEqual(['2026-06-01', '2026-05-01']);
  });

  it('deleteMonth issues the delete_month RPC with the target month', async () => {
    mockMonthItems([]);
    rpcMock.mockResolvedValue({ error: null });
    await deleteMonth('2026-07-01');
    expect(calls).toContainEqual({
      kind: 'rpc',
      args: ['delete_month', { target_month: '2026-07-01' }],
    });
  });

  it('deleteMonth throws when the RPC returns an error', async () => {
    mockMonthItems([]);
    rpcMock.mockResolvedValue({ error: new Error('cannot delete current or past months') });
    await expect(deleteMonth('2026-06-01')).rejects.toThrow('cannot delete current or past months');
  });

  it('getBudget selects paid_on for line_items', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'line_items') return builder([]);
      return builder(null);
    });
    await getBudget('2026-06-01');
    const lineItemSelect = calls.find(
      (c) => c.kind === 'select' && String(c.args[0]).includes('category_id'),
    );
    expect(String(lineItemSelect?.args[0])).toContain('paid_on');
  });

  it('updateLineItem maps paidOn to paid_on and passes other fields through', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(42, { paidOn: '2026-06-13', projected: 20 });
    const update = calls.find((c) => c.kind === 'update');
    expect(update?.args[0]).toEqual({ paid_on: '2026-06-13', projected: 20 });
  });

  it('updateLineItem maps a null paidOn (un-pay) to paid_on: null', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(7, { paidOn: null });
    const update = calls.find((c) => c.kind === 'update');
    expect(update?.args[0]).toEqual({ paid_on: null });
  });

  it('getExportRows joins line items to category names across all months', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'categories') {
        const b = builder();
        (b as { eq: (...a: unknown[]) => unknown }).eq = () =>
          Promise.resolve({
            data: [
              { id: 1, name: 'Food' },
              { id: 2, name: 'Rent' },
            ],
            error: null,
          });
        return b;
      }
      if (table === 'line_items') {
        const b = builder();
        (b as { order: (...a: unknown[]) => unknown }).order = () =>
          Promise.resolve({
            data: [
              { period_month: '2026-05-01', category_id: 1, name: 'Groceries', projected: 400, actual: 380 },
              { period_month: '2026-06-01', category_id: 2, name: 'Apartment', projected: 1650, actual: 1650 },
            ],
            error: null,
          });
        return b;
      }
      return builder();
    });

    const rows = await getExportRows();
    expect(rows).toEqual([
      { month: '2026-05-01', category: 'Food', item: 'Groceries', projected: 400, actual: 380,
        currency: '', baseProjected: 400, baseActual: 380 },
      { month: '2026-06-01', category: 'Rent', item: 'Apartment', projected: 1650, actual: 1650,
        currency: '', baseProjected: 1650, baseActual: 1650 },
    ]);
  });

  it('getBudget selects the per-expense currency columns', async () => {
    fromMock.mockImplementation((table: string) => {
      const b = builder([]);
      (b as { order: (...a: unknown[]) => unknown }).order = () =>
        Promise.resolve({ data: [], error: null });
      if (table === 'income') return builder({ projected: 0, actual: 0 });
      return b;
    });

    await getBudget('2026-06-01');

    const selects = calls.filter((c) => c.kind === 'select').map((c) => String(c.args[0]));
    const itemSelect = selects.find((sel) => sel.includes('paid_on'));
    expect(itemSelect).toContain('currency');
    expect(itemSelect).toContain('rate_units_per_usd');
  });

  it('updateLineItem clears currency and override when passed explicit nulls', async () => {
    fromMock.mockImplementation(() => {
      const b = builder() as Record<string, unknown>;
      b.eq = (...args: unknown[]) => { calls.push({ kind: 'eq', args }); return Promise.resolve({ error: null }); };
      return b;
    });

    await updateLineItem(1, { currency: null, rateUnitsPerUsd: null });

    const patch = calls.find((c) => c.kind === 'update')?.args[0] as Record<string, unknown>;
    // Presence-checked: an explicit null must reach the DB, not be dropped.
    expect('currency' in patch).toBe(true);
    expect(patch.currency).toBeNull();
    expect('rate_units_per_usd' in patch).toBe(true);
    expect(patch.rate_units_per_usd).toBeNull();
  });

  it('updateLineItem maps a currency and override through to snake_case', async () => {
    fromMock.mockImplementation(() => {
      const b = builder() as Record<string, unknown>;
      b.eq = (...args: unknown[]) => { calls.push({ kind: 'eq', args }); return Promise.resolve({ error: null }); };
      return b;
    });

    await updateLineItem(1, { currency: 'VES', rateUnitsPerUsd: 800 });

    const patch = calls.find((c) => c.kind === 'update')?.args[0] as Record<string, unknown>;
    expect(patch.currency).toBe('VES');
    expect(patch.rate_units_per_usd).toBe(800);
    expect('rateUnitsPerUsd' in patch).toBe(false);
  });

  it('getBudget selects due_on', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'income') return builder({ projected: 0, actual: 0 });
      return builder([]);
    });
    await getBudget('2026-08-01');
    const lineItemSelect = calls.find(
      (c) => c.kind === 'select' && String(c.args[0]).includes('category_id'),
    );
    expect(String(lineItemSelect?.args[0])).toContain('due_on');
  });

  // Guards the raw `due_on` column against a mis-wired mapper (e.g. reading
  // `paid_on` into `dueOn`) that would pass typecheck and the select-string
  // assertion above without this.
  it('maps the raw due_on column onto LineItem.dueOn', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'income') return builder({ projected: 0, actual: 0 });
      if (table === 'categories') {
        const b = builder();
        (b as { order: (...a: unknown[]) => unknown }).order = () =>
          Promise.resolve({
            data: [{ id: 1, name: 'Bills', display_order: 1, icon: '🧾' }],
            error: null,
          });
        return b;
      }
      if (table === 'line_items') {
        const b = builder();
        (b as { order: (...a: unknown[]) => unknown }).order = () =>
          Promise.resolve({
            data: [{
              id: 1, category_id: 1, name: 'Rent', projected: 100, actual: 0,
              paid_on: null, due_on: '2026-09-03', currency: null, rate_units_per_usd: null,
            }],
            error: null,
          });
        return b;
      }
      return builder();
    });

    const budget = await getBudget('2026-08-01');
    expect(budget.categories[0].items[0].dueOn).toBe('2026-09-03');
  });

  it('getBudget maps bucket and goal_id, keeping null as null', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'income') return builder({ projected: 0, actual: 0 });
      if (table === 'categories') {
        const b = builder();
        (b as { order: (...a: unknown[]) => unknown }).order = () =>
          Promise.resolve({
            data: [
              { id: 1, name: 'Invest', display_order: 1, icon: '📈', bucket: 'savings' },
              { id: 2, name: 'Misc', display_order: 2, icon: '🧾', bucket: null },
            ],
            error: null,
          });
        return b;
      }
      if (table === 'line_items') {
        const b = builder();
        (b as { order: (...a: unknown[]) => unknown }).order = () =>
          Promise.resolve({
            data: [
              { id: 1, category_id: 1, name: 'ETF', projected: 1, actual: 0, paid_on: null,
                due_on: null, currency: null, rate_units_per_usd: null, goal_id: 7 },
              { id: 2, category_id: 2, name: 'Gum', projected: 1, actual: 0, paid_on: null,
                due_on: null, currency: null, rate_units_per_usd: null, goal_id: null },
            ],
            error: null,
          });
        return b;
      }
      return builder();
    });

    const budget = await getBudget('2026-08-01');
    expect(budget.categories[0].bucket).toBe('savings');
    expect(budget.categories[1].bucket).toBeNull();
    expect(budget.categories[0].items[0].goalId).toBe(7);
    expect(budget.categories[1].items[0].goalId).toBeNull();
    const selects = calls.filter((c) => c.kind === 'select').map((c) => String(c.args[0]));
    expect(selects.some((s) => s.includes('display_order') && s.includes('bucket'))).toBe(true);
    expect(selects.some((s) => s.includes('category_id') && s.includes('goal_id'))).toBe(true);
  });

  it('updateLineItem sends goal_id null when goalId is explicitly null', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(7, { goalId: null });
    expect(calls.find((c) => c.kind === 'update')?.args[0]).toEqual({ goal_id: null });
  });

  it('updateLineItem maps a goalId to goal_id and omits it when absent', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(7, { goalId: 3 });
    expect(calls.find((c) => c.kind === 'update')?.args[0]).toEqual({ goal_id: 3 });
    calls.length = 0;
    await updateLineItem(7, { projected: 5 });
    expect(calls.find((c) => c.kind === 'update')?.args[0]).toEqual({ projected: 5 });
  });

  it('updateLineItem maps dueOn to due_on', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(42, { dueOn: '2026-09-01' });
    const update = calls.find((c) => c.kind === 'update');
    expect(update?.args[0]).toEqual({ due_on: '2026-09-01' });
  });

  it('updateLineItem maps a null dueOn to due_on: null', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(7, { dueOn: null });
    const update = calls.find((c) => c.kind === 'update');
    expect(update?.args[0]).toEqual({ due_on: null });
  });

  it('updateLineItem omits due_on when the key is absent', async () => {
    fromMock.mockReturnValue(builder(null));
    await updateLineItem(7, { name: 'Rent' });
    const update = calls.find((c) => c.kind === 'update');
    expect(update?.args[0]).not.toHaveProperty('due_on');
  });

  describe('attachment cleanup on delete', () => {
    it('deleteLineItem removes its attachments before deleting the item', async () => {
      const order: string[] = [];
      removeAttachmentsForItems.mockImplementation(async () => { order.push('attachments'); });
      fromMock.mockImplementation(() => ({
        delete: () => { order.push('item'); return { eq: () => Promise.resolve({ error: null }) }; },
      }));

      await deleteLineItem(42);

      expect(removeAttachmentsForItems).toHaveBeenCalledWith([42]);
      expect(order).toEqual(['attachments', 'item']);
    });

    // If cleanup fails we must not delete the item — its rows are the only
    // record of which files exist.
    it('does not delete the item when attachment cleanup fails', async () => {
      removeAttachmentsForItems.mockRejectedValue(new Error('storage down'));
      let deleted = false;
      fromMock.mockImplementation(() => ({
        delete: () => { deleted = true; return { eq: () => Promise.resolve({ error: null }) }; },
      }));

      await expect(deleteLineItem(42)).rejects.toThrow('storage down');
      expect(deleted).toBe(false);
    });

    it('deleteMonth clears attachments for every item in the month before the RPC', async () => {
      mockMonthItems([7, 8, 9]);
      rpcMock.mockResolvedValue({ error: null });

      await deleteMonth('2026-09-01');

      expect(removeAttachmentsForItems).toHaveBeenCalledWith([7, 8, 9]);
      expect(rpcMock).toHaveBeenCalled();
    });
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Call = { kind: string; args: unknown[] };
const calls: Call[] = [];

function builder(terminalData: unknown = []) {
  const chain: Record<string, unknown> = {};
  const proxy: Record<string, unknown> = chain;
  const methods = ['select', 'eq', 'order', 'single', 'maybeSingle', 'insert', 'update', 'limit'];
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

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
    from: (...args: unknown[]) => { calls.push({ kind: 'from', args }); return fromMock(...args); },
    rpc: (...args: unknown[]) => { calls.push({ kind: 'rpc', args }); return rpcMock(...args); },
  },
}));

import {
  addCategory,
  renameCategory,
  setCategoryIcon,
  moveAndDeleteCategory,
  reorderCategories,
  setCategoryBucket,
} from './categories';

beforeEach(() => {
  calls.length = 0;
  fromMock.mockReset();
  rpcMock.mockReset();
});

describe('api/categories', () => {
  it('addCategory inserts row with user_id + name + icon + computed display_order', async () => {
    // First call: SELECT max(display_order) -> returns 8.
    // Second call: INSERT row.
    fromMock.mockImplementationOnce(() => {
      const b = builder();
      (b as { order: (...a: unknown[]) => unknown }).order = () =>
        Promise.resolve({ data: [{ display_order: 8 }], error: null });
      return b;
    });
    fromMock.mockImplementationOnce(() =>
      builder({ id: 99, name: 'Vacation', display_order: 9, icon: '🏝', bucket: null }),
    );

    const created = await addCategory('Vacation', '🏝');

    const insertCall = calls.find((c) => c.kind === 'insert');
    expect(insertCall).toEqual({
      kind: 'insert',
      args: [{ user_id: 'user-1', name: 'Vacation', icon: '🏝', display_order: 9 }],
    });
    expect(created).toEqual({ id: 99, name: 'Vacation', display_order: 9, icon: '🏝', bucket: null });
  });

  it('renameCategory updates name by id', async () => {
    fromMock.mockImplementation(() => builder());
    await renameCategory(42, 'Mortgage');
    expect(calls.find((c) => c.kind === 'update')).toEqual({ kind: 'update', args: [{ name: 'Mortgage' }] });
    expect(calls.find((c) => c.kind === 'eq')).toEqual({ kind: 'eq', args: ['id', 42] });
  });

  it('setCategoryIcon updates icon by id', async () => {
    fromMock.mockImplementation(() => builder());
    await setCategoryIcon(42, '🏠');
    expect(calls.find((c) => c.kind === 'update')).toEqual({ kind: 'update', args: [{ icon: '🏠' }] });
    expect(calls.find((c) => c.kind === 'eq')).toEqual({ kind: 'eq', args: ['id', 42] });
  });

  it('moveAndDeleteCategory issues move_and_delete_category RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });
    await moveAndDeleteCategory(1, 2);
    expect(calls.find((c) => c.kind === 'rpc')).toEqual({
      kind: 'rpc',
      args: ['move_and_delete_category', { src_id: 1, dst_id: 2 }],
    });
  });

  it('reorderCategories issues reorder_categories RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });
    await reorderCategories([3, 1, 2]);
    expect(calls.find((c) => c.kind === 'rpc')).toEqual({
      kind: 'rpc',
      args: ['reorder_categories', { ordered_ids: [3, 1, 2] }],
    });
  });

  describe('setCategoryBucket', () => {
    function mockTables(ruleStart: string | null) {
      fromMock.mockImplementation((table: string) => {
        if (table === 'user_preferences') {
          const chain: Record<string, unknown> = {};
          chain.select = (...args: unknown[]) => { calls.push({ kind: 'prefs-select', args }); return chain; };
          chain.eq = () => chain;
          chain.maybeSingle = () =>
            Promise.resolve({ data: { rule_start_month: ruleStart }, error: null });
          chain.upsert = (...args: unknown[]) => {
            calls.push({ kind: 'prefs-upsert', args });
            return Promise.resolve({ error: null });
          };
          return chain;
        }
        return builder();
      });
    }

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-15T12:00:00'));
    });
    afterEach(() => vi.useRealTimers());

    it('updates the category bucket and stamps rule_start_month when it is null', async () => {
      mockTables(null);
      await setCategoryBucket(5, 'needs');
      expect(calls.find((c) => c.kind === 'update')?.args[0]).toEqual({ bucket: 'needs' });
      expect(calls.find((c) => c.kind === 'eq')).toEqual({ kind: 'eq', args: ['id', 5] });
      const upsert = calls.find((c) => c.kind === 'prefs-upsert');
      expect(upsert?.args[0]).toMatchObject({ user_id: 'user-1', rule_start_month: '2026-12-01' });
      expect(upsert?.args[1]).toEqual({ onConflict: 'user_id' });
    });

    it('leaves rule_start_month alone when already set', async () => {
      mockTables('2026-12-01');
      await setCategoryBucket(5, 'wants');
      expect(calls.some((c) => c.kind === 'prefs-upsert')).toBe(false);
    });

    it('accepts null to clear the bucket', async () => {
      mockTables('2026-11-01');
      await setCategoryBucket(5, null);
      expect(calls.find((c) => c.kind === 'update')?.args[0]).toEqual({ bucket: null });
    });

    it('choosing "No group" never stamps rule_start_month, even when it is null', async () => {
      mockTables(null);
      await setCategoryBucket(5, null);
      expect(calls.find((c) => c.kind === 'update')?.args[0]).toEqual({ bucket: null });
      expect(calls.some((c) => c.kind === 'prefs-upsert')).toBe(false);
    });

    it('a failed rule_start_month upsert does not undo the committed bucket', async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'user_preferences') {
          const chain: Record<string, unknown> = {};
          chain.select = () => chain;
          chain.eq = () => chain;
          chain.maybeSingle = () => Promise.resolve({ data: { rule_start_month: null }, error: null });
          chain.upsert = () => Promise.resolve({ error: new Error('prefs down') });
          return chain;
        }
        return builder();
      });
      await expect(setCategoryBucket(5, 'needs')).resolves.toBeUndefined();
    });

    it('a failed rule_start_month read does not undo the committed bucket', async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'user_preferences') {
          const chain: Record<string, unknown> = {};
          chain.select = () => chain;
          chain.eq = () => chain;
          chain.maybeSingle = () => Promise.resolve({ data: null, error: new Error('read down') });
          return chain;
        }
        return builder();
      });
      await expect(setCategoryBucket(5, 'needs')).resolves.toBeUndefined();
    });

    it('still throws when the bucket UPDATE itself fails', async () => {
      fromMock.mockImplementation(() => {
        const chain: Record<string, unknown> = {};
        chain.update = () => chain;
        chain.eq = () => Promise.resolve({ error: new Error('update failed') });
        return chain;
      });
      await expect(setCategoryBucket(5, 'needs')).rejects.toThrow('update failed');
    });
  });
});

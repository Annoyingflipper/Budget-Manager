import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PCTS,
  evaluateMonth,
  incomeBase,
  isInRuleRange,
  pctsForMonth,
} from './budgetRule';
import type { Bucket, CategoryWithItems, LineItem } from '../types';

function item(over: Partial<LineItem> = {}): LineItem {
  return {
    id: 1, category_id: 1, name: 'x', projected: 0, actual: 0, paidOn: null, dueOn: null,
    goalId: null, currency: null, rateUnitsPerUsd: null,
    baseProjected: 0, baseActual: 0, rateResolved: true, ...over,
  };
}
function cat(bucket: Bucket | null, items: LineItem[], id = 1): CategoryWithItems {
  return { id, name: 'c', display_order: id, icon: '💵', bucket, items };
}
const income = { projected: 0, actual: 50000 };
const example = [
  cat('needs', [item({ baseActual: 27300, baseProjected: 25000 })], 1),
  cat('wants', [item({ baseActual: 9800 })], 2),
  cat('savings', [item({ baseActual: 6000 })], 3),
];

describe('evaluateMonth', () => {
  it('evaluates the design example', () => {
    const r = evaluateMonth(example, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs).toMatchObject({ limit: 25000, status: 'over', gap: 2300, actual: 27300 });
    expect(r.buckets.wants).toMatchObject({ limit: 15000, status: 'ok', gap: 5200 });
    expect(r.buckets.savings).toMatchObject({ limit: 10000, status: 'short', gap: 4000 });
    expect(r.buckets.needs.pctOfIncome).toBe(54.6);
    expect(r.meetsRule).toBe(false);
  });

  it('treats the limits as inclusive boundaries', () => {
    const cats = [
      cat('needs', [item({ baseActual: 25000 })], 1),
      cat('savings', [item({ baseActual: 10000 })], 2),
    ];
    const r = evaluateMonth(cats, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs.status).toBe('ok');
    expect(r.buckets.savings).toMatchObject({ status: 'ok', gap: 0 });
    expect(r.meetsRule).toBe(true);
  });

  it('is not evaluated when there is no income at all', () => {
    expect(evaluateMonth(example, { projected: 0, actual: 0 }, DEFAULT_PCTS)).toEqual({ evaluated: false });
  });

  it('falls back to projected income', () => {
    const r = evaluateMonth(example, { projected: 40000, actual: 0 }, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.income).toBe(40000);
    expect(r.buckets.needs.limit).toBe(20000);
  });

  it('sums base amounts, not native ones', () => {
    const cats = [cat('needs', [item({ actual: 100, baseActual: 2, projected: 50, baseProjected: 1 })])];
    const r = evaluateMonth(cats, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs.actual).toBe(2);
    expect(r.buckets.needs.planned).toBe(1);
  });

  it('counts unassigned categories and excludes them from sums', () => {
    const cats = [
      cat('needs', [item({ baseActual: 10 })], 1),
      cat(null, [item({ baseActual: 999 })], 2),
      cat(null, [], 3),
    ];
    const r = evaluateMonth(cats, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.unassignedCount).toBe(2);
    expect(r.buckets.needs.actual).toBe(10);
    expect(r.buckets.wants.actual + r.buckets.savings.actual).toBe(0);
  });

  it('rounds to cents', () => {
    const cats = [cat('needs', [item({ baseActual: 0.1 }), item({ id: 2, baseActual: 0.2 })])];
    const r = evaluateMonth(cats, { projected: 0, actual: 33.33 }, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs.actual).toBe(0.3);
    expect(r.buckets.needs.limit).toBe(16.67);
  });
});

describe('incomeBase', () => {
  it('uses actual when positive, else projected', () => {
    expect(incomeBase({ projected: 10, actual: 20 })).toBe(20);
    expect(incomeBase({ projected: 10, actual: 0 })).toBe(10);
    expect(incomeBase({ projected: 0, actual: 0 })).toBe(0);
  });
});

describe('pctsForMonth', () => {
  const rows = [
    { effectiveMonth: '2026-12-01', needs: 50, wants: 30, savings: 20 },
    { effectiveMonth: '2027-03-01', needs: 60, wants: 20, savings: 20 },
  ];
  it('picks the latest row at or before the month', () => {
    expect(pctsForMonth(rows, '2026-11-01')).toEqual(DEFAULT_PCTS);
    expect(pctsForMonth(rows, '2027-02-01')).toEqual({ needs: 50, wants: 30, savings: 20 });
    expect(pctsForMonth(rows, '2027-03-01')).toEqual({ needs: 60, wants: 20, savings: 20 });
    expect(pctsForMonth(rows, '2027-04-01')).toEqual({ needs: 60, wants: 20, savings: 20 });
  });
  it('does not depend on row order', () => {
    expect(pctsForMonth([...rows].reverse(), '2027-04-01').needs).toBe(60);
  });
});

describe('isInRuleRange', () => {
  it('is false without a start month and true from it onward', () => {
    expect(isInRuleRange('2026-12-01', null)).toBe(false);
    expect(isInRuleRange('2026-11-01', '2026-12-01')).toBe(false);
    expect(isInRuleRange('2026-12-01', '2026-12-01')).toBe(true);
    expect(isInRuleRange('2027-01-01', '2026-12-01')).toBe(true);
  });
});

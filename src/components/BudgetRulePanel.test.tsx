import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BudgetRulePanel, { BudgetRuleInvite } from './BudgetRulePanel';
import { DEFAULT_PCTS, evaluateMonth } from '../utils/budgetRule';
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
const example = [
  cat('needs', [item({ baseActual: 27300, baseProjected: 25000 })], 1),
  cat('wants', [item({ baseActual: 9800, baseProjected: 9000 })], 2),
  cat('savings', [item({ baseActual: 6000, baseProjected: 10000 })], 3),
];

describe('BudgetRulePanel', () => {
  it('shows heading, income and per-group status text', () => {
    const evaluation = evaluateMonth(example, { projected: 0, actual: 50000 }, DEFAULT_PCTS);
    render(<BudgetRulePanel evaluation={evaluation} monthLabel="June 2026" onOpenSettings={() => {}} />);
    expect(screen.getByText(/50 \/ 30 \/ 20 — June 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Income \$50,000\.00/)).toBeInTheDocument();
    expect(screen.getByText('over by $2,300.00')).toBeInTheDocument();
    expect(screen.getByText('$5,200.00 left')).toBeInTheDocument();
    expect(screen.getByText('missing $4,000.00')).toBeInTheDocument();
    expect(screen.getByText('Plan $25,000.00')).toBeInTheDocument();
  });

  it('says on track when savings meet the limit', () => {
    const cats = [cat('savings', [item({ baseActual: 10000 })])];
    const evaluation = evaluateMonth(cats, { projected: 0, actual: 50000 }, DEFAULT_PCTS);
    render(<BudgetRulePanel evaluation={evaluation} monthLabel="June 2026" onOpenSettings={() => {}} />);
    expect(screen.getByText('on track')).toBeInTheDocument();
  });

  it('asks for income when not evaluated, with no NaN', () => {
    const { container } = render(
      <BudgetRulePanel evaluation={{ evaluated: false }} monthLabel="June 2026" onOpenSettings={() => {}} />,
    );
    expect(screen.getByText("Set this month's income to see your 50/30/20.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN/);
  });

  it('offers a shortcut to Settings when categories are unassigned', async () => {
    const onOpenSettings = vi.fn();
    const evaluation = evaluateMonth(
      [...example, cat(null, [], 4), cat(null, [], 5)],
      { projected: 0, actual: 50000 },
      DEFAULT_PCTS,
    );
    render(<BudgetRulePanel evaluation={evaluation} monthLabel="June 2026" onOpenSettings={onOpenSettings} />);
    await userEvent.click(screen.getByRole('button', { name: '2 categories have no group — assign in Settings' }));
    expect(onOpenSettings).toHaveBeenCalled();
  });
});

describe('BudgetRuleInvite', () => {
  it('invites and opens Settings', async () => {
    const onOpenSettings = vi.fn();
    render(<BudgetRuleInvite onOpenSettings={onOpenSettings} />);
    expect(screen.getByText(/Track the 50\/30\/20 rule/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Set it up' }));
    expect(onOpenSettings).toHaveBeenCalled();
  });
});

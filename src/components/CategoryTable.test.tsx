import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CategoryTable from './CategoryTable';
import * as api from '../api/budget';
import type { CategoryWithItems, Goal, LineItem } from '../types';

vi.mock('../api/budget');

const baseCategory: CategoryWithItems = {
  id: 1,
  name: 'Services',
  display_order: 1,
  icon: '🛠',
  bucket: null,
  items: [],
};

const claudeItem: LineItem = {
  id: 100,
  category_id: 1,
  name: 'Claude',
  projected: 20,
  actual: 20,
  paidOn: null,
  dueOn: null, goalId: null,
  currency: null,
  rateUnitsPerUsd: null,
  baseProjected: 20,
  baseActual: 20,
  rateResolved: true,
};

function setup(category: CategoryWithItems = baseCategory, periodMonth = '2026-06-01') {
  const onCategoryChange = vi.fn();
  render(
    <CategoryTable
      category={category}
      periodMonth={periodMonth}
      onCategoryChange={onCategoryChange}
    />,
  );
  return { onCategoryChange };
}

beforeEach(() => { vi.resetAllMocks(); });

describe('CategoryTable', () => {
  it('renders EmptyCategoryCard when no items and not drafting', () => {
    setup();
    expect(screen.getByText(/nothing here yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add first/i })).toBeInTheDocument();
  });

  it('renders the table layout when items exist', () => {
    setup({ ...baseCategory, items: [claudeItem] });
    expect(screen.getByDisplayValue('Claude')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add item/i })).toBeInTheDocument();
    expect(screen.getByText('Subtotal')).toBeInTheDocument();
  });

  it('+ Add item opens a draft row with a name input visible', async () => {
    const user = userEvent.setup();
    setup({ ...baseCategory, items: [claudeItem] });
    await user.click(screen.getByRole('button', { name: /add item/i }));
    expect(screen.getByPlaceholderText('Item name')).toBeInTheDocument();
  });

  it('typing name + projected + actual and tabbing away calls addLineItem with periodMonth and onCategoryChange', async () => {
    const user = userEvent.setup();
    vi.mocked(api.addLineItem).mockResolvedValue({
      id: 200,
      category_id: 1,
      name: 'Netflix',
      projected: 15,
      actual: 17,
      paidOn: null,
      dueOn: null, goalId: null,
      currency: null,
      rateUnitsPerUsd: null,
      baseProjected: 15,
      baseActual: 17,
      rateResolved: true,
    });
    const { onCategoryChange } = setup({ ...baseCategory, items: [claudeItem] });
    await user.click(screen.getByRole('button', { name: /add item/i }));
    await user.type(screen.getByPlaceholderText('Item name'), 'Netflix');
    await user.tab();
    await user.clear(screen.getByLabelText('Projected'));
    await user.type(screen.getByLabelText('Projected'), '15');
    await user.tab();
    await user.clear(screen.getByLabelText('Actual'));
    await user.type(screen.getByLabelText('Actual'), '17');
    await user.tab();
    await waitFor(() => {
      expect(api.addLineItem).toHaveBeenCalledWith('2026-06-01', 1, {
        name: 'Netflix',
        projected: 15,
        actual: 17,
      });
      expect(onCategoryChange).toHaveBeenCalled();
    });
  });

  it('pressing Escape on the draft row discards it without an API call', async () => {
    const user = userEvent.setup();
    setup({ ...baseCategory, items: [claudeItem] });
    await user.click(screen.getByRole('button', { name: /add item/i }));
    await user.type(screen.getByPlaceholderText('Item name'), 'Half');
    await user.keyboard('{Escape}');
    expect(api.addLineItem).not.toHaveBeenCalled();
  });

  it('renders a budget-health bar reflecting the category subtotal', () => {
    setup({
      ...baseCategory,
      items: [
        { id: 200, category_id: 1, name: 'Internet', projected: 80, actual: 85, paidOn: null, dueOn: null, goalId: null,
          currency: null, rateUnitsPerUsd: null, baseProjected: 80, baseActual: 85, rateResolved: true },
        { id: 201, category_id: 1, name: 'Phone', projected: 50, actual: 50, paidOn: null, dueOn: null, goalId: null,
          currency: null, rateUnitsPerUsd: null, baseProjected: 50, baseActual: 50, rateResolved: true },
      ],
    });
    const bar = screen.getByRole('progressbar');
    // subtotal: projected 130, actual 135 -> over by 5
    expect(bar).toHaveAttribute('data-state', 'over');
    expect(bar).toHaveAttribute('aria-label', 'Services budget: over by $5.00');
  });

  it('only one row at a time is in confirm state (click delete on row B clears row A)', async () => {
    const user = userEvent.setup();
    const itemA: LineItem = { id: 100, category_id: 1, name: 'A', projected: 1, actual: 1, paidOn: null, dueOn: null, goalId: null,
      currency: null, rateUnitsPerUsd: null, baseProjected: 1, baseActual: 1, rateResolved: true };
    const itemB: LineItem = { id: 101, category_id: 1, name: 'B', projected: 2, actual: 2, paidOn: null, dueOn: null, goalId: null,
      currency: null, rateUnitsPerUsd: null, baseProjected: 2, baseActual: 2, rateResolved: true };
    setup({ ...baseCategory, items: [itemA, itemB] });
    // Two delete buttons visible initially.
    const deleteButtons = screen.getAllByLabelText('Delete row');
    expect(deleteButtons).toHaveLength(2);
    // Click A's delete -> A turns into Confirm, B stays as Delete.
    await user.click(deleteButtons[0]);
    expect(screen.getAllByLabelText('Confirm delete')).toHaveLength(1);
    expect(screen.getAllByLabelText('Delete row')).toHaveLength(1);
    // Click B's delete -> B turns into Confirm, A goes back to Delete.
    await user.click(screen.getByLabelText('Delete row'));
    expect(screen.getAllByLabelText('Confirm delete')).toHaveLength(1);
    expect(screen.getAllByLabelText('Delete row')).toHaveLength(1);
    // Sanity check: row B is the confirming one (it has the projected value 2).
    expect(screen.getAllByDisplayValue('2').length).toBeGreaterThan(0);
  });

  describe('group chip', () => {
    const withItem = { ...baseCategory, items: [claudeItem] };
    it('renders nothing when bucket is undefined', () => {
      setup(withItem);
      expect(screen.queryByText(/^(Needs|Wants|Savings)/)).not.toBeInTheDocument();
    });
    it('renders plain Wants when ok', () => {
      render(<CategoryTable category={withItem} periodMonth="2026-06-01" onCategoryChange={vi.fn()} bucket="wants" bucketStatus="ok" />);
      const chip = screen.getByText('Wants');
      expect(chip).toHaveClass('text-muted');
      expect(chip).not.toHaveClass('text-negative');
    });
    it('renders Needs · over in negative when over', () => {
      render(<CategoryTable category={withItem} periodMonth="2026-06-01" onCategoryChange={vi.fn()} bucket="needs" bucketStatus="over" />);
      expect(screen.getByText('Needs · over')).toHaveClass('text-negative');
    });
    it('renders Savings · short on an empty card too', () => {
      render(<CategoryTable category={baseCategory} periodMonth="2026-06-01" onCategoryChange={vi.fn()} bucket="savings" bucketStatus="short" />);
      expect(screen.getByText('Savings · short')).toHaveClass('text-negative');
    });
  });

  describe('goals', () => {
    const goals: Goal[] = [{ id: 3, name: 'Trip', icon: '✈️', targetAmount: 2000, displayOrder: 1 }];
    const withItem = { ...baseCategory, items: [claudeItem] };

    it('passes goals to rows only for a savings category', () => {
      render(<CategoryTable category={{ ...withItem, bucket: 'savings' }} periodMonth="2026-06-01" onCategoryChange={vi.fn()} goals={goals} />);
      expect(screen.getByLabelText('Goal for Claude')).toBeInTheDocument();
    });

    it('does not render the picker for a non-savings category', () => {
      render(<CategoryTable category={{ ...withItem, bucket: 'needs' }} periodMonth="2026-06-01" onCategoryChange={vi.fn()} goals={goals} />);
      expect(screen.queryByLabelText('Goal for Claude')).toBeNull();
    });
  });
});

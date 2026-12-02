import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HistoryInput } from '../types';

const listGoals = vi.fn();
const addGoal = vi.fn();
const updateGoal = vi.fn();
const deleteGoal = vi.fn();
const getRuleHistory = vi.fn();
const listRuleSettings = vi.fn();
const getRuleStartMonth = vi.fn();

vi.mock('../api/goals', () => ({
  listGoals: (...a: unknown[]) => listGoals(...a),
}));
vi.mock('../api/goalsAdmin', () => ({
  addGoal: (...a: unknown[]) => addGoal(...a),
  updateGoal: (...a: unknown[]) => updateGoal(...a),
  deleteGoal: (...a: unknown[]) => deleteGoal(...a),
  getRuleHistory: (...a: unknown[]) => getRuleHistory(...a),
}));
vi.mock('../api/budgetRule', () => ({
  listRuleSettings: (...a: unknown[]) => listRuleSettings(...a),
  getRuleStartMonth: (...a: unknown[]) => getRuleStartMonth(...a),
}));

import Goals from './Goals';
import { formatMonth, prevMonth } from '../utils/month';

const NOW = formatMonth(new Date());
const LAST = prevMonth(NOW);
const OLDER = prevMonth(LAST);

function item(over: Record<string, unknown>) {
  return {
    id: 1, category_id: 1, name: 'x', projected: 0, actual: 0,
    baseProjected: 0, baseActual: 0, rateResolved: true, goalId: null, ...over,
  };
}
function cat(id: number, bucket: 'needs' | 'wants' | 'savings', items: unknown[]) {
  return { id, name: bucket, icon: 'x', display_order: id, bucket, items };
}
/** Income 1000: needs 500, wants 300, savings 200 => met. */
const MET = [
  cat(1, 'needs', [item({ id: 1, baseActual: 500 })]),
  cat(2, 'wants', [item({ id: 2, baseActual: 300 })]),
  cat(3, 'savings', [item({ id: 3, baseActual: 200, goalId: 7 })]),
];
const MISSED = [
  cat(1, 'needs', [item({ id: 4, baseActual: 800 })]),
  cat(2, 'wants', [item({ id: 5, baseActual: 100 })]),
  cat(3, 'savings', [item({ id: 6, baseActual: 100 })]),
];
const HISTORY = {
  months: [
    { month: OLDER, income: { projected: 1000, actual: 1000 }, categories: MISSED },
    { month: LAST, income: { projected: 1000, actual: 1000 }, categories: MET },
    { month: NOW, income: { projected: 1000, actual: 1000 }, categories: MET },
  ],
} as unknown as HistoryInput;

const SETTINGS = [{ effectiveMonth: OLDER, needs: 50, wants: 30, savings: 20 }];

function setup(opts: { start?: string | null; goals?: unknown[]; income?: { projected: number; actual: number }; settings?: unknown[]; onGoalsChanged?: () => void } = {}) {
  listGoals.mockResolvedValue(opts.goals ?? []);
  listRuleSettings.mockResolvedValue(opts.settings ?? SETTINGS);
  getRuleStartMonth.mockResolvedValue(opts.start === undefined ? OLDER : opts.start);
  getRuleHistory.mockResolvedValue(HISTORY);
  const onGoalsChanged = opts.onGoalsChanged ?? vi.fn();
  render(
    <Goals
      onBack={vi.fn()}
      base="USD"
      currentIncome={opts.income ?? { projected: 50000, actual: 50000 }}
      onGoalsChanged={onGoalsChanged}
    />,
  );
  return { onGoalsChanged };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('Goals page', () => {
  it('shows invested total and streak from the history', async () => {
    setup();
    expect(await screen.findByText('$500.00')).toBeInTheDocument();
    expect(screen.getByText(/Invested since/)).toBeInTheDocument();
    expect(screen.getByText('Months in a row on target')).toBeInTheDocument();
    expect(screen.getByTestId('streak')).toHaveTextContent('1');
    expect(getRuleHistory).toHaveBeenCalledWith(OLDER, NOW);
  });

  it('prompts to assign categories when no start month', async () => {
    setup({ start: null });
    expect(await screen.findByText('Assign your categories in Settings to start tracking.')).toBeInTheDocument();
    expect(getRuleHistory).not.toHaveBeenCalled();
  });

  it('renders history rows with their states', async () => {
    setup();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Needs %')).toBeInTheDocument();
    expect(within(table).getByText('Wants %')).toBeInTheDocument();
    expect(within(table).getByText('Savings %')).toBeInTheDocument();
    expect(within(table).getByText('In progress')).toBeInTheDocument();
    expect(within(table).getByText('On target')).toBeInTheDocument();
    expect(within(table).getByText('Missed')).toBeInTheDocument();
  });

  it('shows a month\'s own split when it differs from today\'s', async () => {
    setup({
      settings: [
        { effectiveMonth: OLDER, needs: 60, wants: 20, savings: 20 },
        { effectiveMonth: LAST, needs: 50, wants: 30, savings: 20 },
      ],
    });
    await screen.findByRole('table');
    expect(screen.getByText('60/20/20')).toBeInTheDocument();
    expect(screen.queryByText('50/30/20')).not.toBeInTheDocument();
  });

  it('suggests goals sized from income', async () => {
    setup();
    expect(await screen.findByRole('button', { name: /Emergency fund — 6× income \(\$300,000\.00\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Financial freedom — 150× income \(\$7,500,000\.00\)/ })).toBeInTheDocument();
  });

  it('adds a goal from a suggestion with the computed target', async () => {
    const onGoalsChanged = vi.fn();
    addGoal.mockResolvedValue({ id: 9, name: 'Emergency fund', icon: '🎯', targetAmount: 300000, displayOrder: 1 });
    setup({ onGoalsChanged });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Emergency fund — 6×/ }));
    expect(addGoal).toHaveBeenCalledWith({ name: 'Emergency fund', targetAmount: 300000 });
    expect(onGoalsChanged).toHaveBeenCalled();
    expect(await screen.findByText('Emergency fund')).toBeInTheDocument();
  });

  it('hides a suggestion once a goal of that name exists', async () => {
    setup({ goals: [{ id: 1, name: 'Emergency fund', icon: '🎯', targetAmount: 100, displayOrder: 1 }] });
    await screen.findByText('Emergency fund');
    expect(screen.queryByRole('button', { name: /Emergency fund — 6×/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Financial freedom — 150×/ })).toBeInTheDocument();
  });

  it('with zero income opens the add form prefilled and without an amount', async () => {
    setup({ income: { projected: 0, actual: 0 } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Emergency fund — 6× income/ }));
    expect(screen.getByLabelText('Goal name')).toHaveValue('Emergency fund');
    expect(screen.getByLabelText('Target amount')).toHaveValue(null);
    expect(addGoal).not.toHaveBeenCalled();
  });

  it('adds a custom goal via the form', async () => {
    addGoal.mockResolvedValue({ id: 3, name: 'Trip', icon: '🎯', targetAmount: 800, displayOrder: 1 });
    const { onGoalsChanged } = setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add goal' }));
    await user.type(screen.getByLabelText('Goal name'), 'Trip');
    await user.type(screen.getByLabelText('Target amount'), '800');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(addGoal).toHaveBeenCalledWith({ name: 'Trip', targetAmount: 800 });
    expect(onGoalsChanged).toHaveBeenCalled();
  });

  it('progressbar reads 100 when savings exceed the target', async () => {
    setup({ goals: [{ id: 7, name: 'Trip', icon: '🎯', targetAmount: 100, displayOrder: 1 }] });
    const bar = await screen.findByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '100');
  });

  it('deleting a goal calls the API and notifies the app', async () => {
    deleteGoal.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { onGoalsChanged } = setup({ goals: [{ id: 7, name: 'Trip', icon: '🎯', targetAmount: 100, displayOrder: 1 }] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete Trip' }));
    expect(deleteGoal).toHaveBeenCalledWith(7);
    expect(onGoalsChanged).toHaveBeenCalled();
  });

  it('a double-tap on a suggestion adds the goal once', async () => {
    let resolve!: (g: unknown) => void;
    addGoal.mockReturnValue(new Promise((r) => { resolve = r; }));
    setup();
    const user = userEvent.setup();
    const btn = await screen.findByRole('button', { name: /Emergency fund — 6×/ });
    await user.click(btn);
    await user.click(btn);
    expect(addGoal).toHaveBeenCalledTimes(1);
    resolve({ id: 9, name: 'Emergency fund', icon: '🎯', targetAmount: 300000, displayOrder: 1 });
    expect(await screen.findByText('Emergency fund')).toBeInTheDocument();
  });

  it('a double-submit of the add form adds the goal once', async () => {
    let resolve!: (g: unknown) => void;
    addGoal.mockReturnValue(new Promise((r) => { resolve = r; }));
    setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add goal' }));
    await user.type(screen.getByLabelText('Goal name'), 'Trip');
    await user.type(screen.getByLabelText('Target amount'), '800{Enter}{Enter}');
    expect(addGoal).toHaveBeenCalledTimes(1);
    resolve({ id: 3, name: 'Trip', icon: '🎯', targetAmount: 800, displayOrder: 1 });
    await screen.findByText('Trip');
  });

  it('allows a new add once the previous one has settled', async () => {
    addGoal.mockRejectedValueOnce(new Error('boom'));
    setup();
    const user = userEvent.setup();
    const btn = await screen.findByRole('button', { name: /Emergency fund — 6×/ });
    await user.click(btn);
    await screen.findByText('boom');
    addGoal.mockResolvedValue({ id: 9, name: 'Emergency fund', icon: '🎯', targetAmount: 300000, displayOrder: 1 });
    await user.click(await screen.findByRole('button', { name: /Emergency fund — 6×/ }));
    expect(addGoal).toHaveBeenCalledTimes(2);
  });

  it('limits goal names to the 60 characters the database allows', async () => {
    setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add goal' }));
    expect(screen.getByLabelText('Goal name')).toHaveAttribute('maxLength', '60');
  });

  it('announces errors with role=alert', async () => {
    addGoal.mockRejectedValue(new Error('boom'));
    setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Emergency fund — 6×/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });

  it('a rejected update restores the previous goal list', async () => {
    updateGoal.mockRejectedValue(new Error('save failed'));
    setup({ goals: [{ id: 7, name: 'Trip', icon: '🎯', targetAmount: 100, displayOrder: 1 }] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit Trip' }));
    const input = screen.getByLabelText('Goal name');
    await user.clear(input);
    await user.type(input, 'Holiday');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('save failed');
    expect(screen.getByText('Trip')).toBeInTheDocument();
    expect(screen.queryByText('Holiday')).not.toBeInTheDocument();
  });

  it('a rejected delete restores the goal', async () => {
    deleteGoal.mockRejectedValue(new Error('delete failed'));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { onGoalsChanged } = setup({ goals: [{ id: 7, name: 'Trip', icon: '🎯', targetAmount: 100, displayOrder: 1 }] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete Trip' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('delete failed');
    expect(screen.getByText('Trip')).toBeInTheDocument();
    expect(onGoalsChanged).not.toHaveBeenCalled();
  });
});

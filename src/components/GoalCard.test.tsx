import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GoalCard from './GoalCard';

const goal = { id: 1, name: 'Emergency fund', icon: '🛟', targetAmount: 1000, displayOrder: 1 };

describe('GoalCard', () => {
  it('shows progress of target and a progressbar', () => {
    render(<GoalCard goal={goal} progress={250} onUpdate={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText('$250.00 of $1,000.00')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  });

  it('caps the progressbar at 100 when over target', () => {
    render(<GoalCard goal={goal} progress={5000} onUpdate={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('edits name and target inline', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    render(<GoalCard goal={goal} progress={0} onUpdate={onUpdate} onDelete={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Edit Emergency fund' }));
    const name = screen.getByLabelText('Goal name');
    await user.clear(name);
    await user.type(name, 'Rainy day');
    const target = screen.getByLabelText('Target amount');
    await user.clear(target);
    await user.type(target, '2000');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onUpdate).toHaveBeenCalledWith(1, { name: 'Rainy day', targetAmount: 2000 });
  });

  it('deletes only after window.confirm', async () => {
    const onDelete = vi.fn();
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<GoalCard goal={goal} progress={0} onUpdate={vi.fn()} onDelete={onDelete} />);
    await user.click(screen.getByRole('button', { name: 'Delete Emergency fund' }));
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete Emergency fund' }));
    expect(onDelete).toHaveBeenCalledWith(1);
    expect(confirm).toHaveBeenCalledWith(
      'Delete Emergency fund? Expenses linked to it stay, they just stop counting toward a goal.',
    );
    confirm.mockRestore();
  });

  it('limits the name to the 60 characters the database allows', async () => {
    const user = userEvent.setup();
    render(<GoalCard goal={goal} progress={0} onUpdate={vi.fn()} onDelete={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Edit Emergency fund' }));
    expect(screen.getByLabelText('Goal name')).toHaveAttribute('maxLength', '60');
  });
});

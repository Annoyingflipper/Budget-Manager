import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CategoryRow from './CategoryRow';
import * as api from '../api/categories';
import type { Category } from '../types';

vi.mock('../api/categories');

const baseCategory: Category = {
  id: 42,
  name: 'Services',
  display_order: 1,
  icon: '🛠',
  bucket: null,
};

function setup(category: Category = baseCategory) {
  const onChange = vi.fn();
  const onDelete = vi.fn();
  render(<CategoryRow category={category} onChange={onChange} onDelete={onDelete} />);
  return { onChange, onDelete };
}

beforeEach(() => { vi.resetAllMocks(); });

describe('CategoryRow', () => {
  it('blur-sm on name input with a new value calls renameCategory and onChange', async () => {
    const user = userEvent.setup();
    vi.mocked(api.renameCategory).mockResolvedValue();
    const { onChange } = setup();
    const input = screen.getByDisplayValue('Services');
    await user.clear(input);
    await user.type(input, 'Mortgage');
    await user.tab();
    await waitFor(() => {
      expect(api.renameCategory).toHaveBeenCalledWith(42, 'Mortgage');
      expect(onChange).toHaveBeenCalledWith({ ...baseCategory, name: 'Mortgage' });
    });
  });

  it('blur-sm with empty input reverts to original and does not call renameCategory', async () => {
    const user = userEvent.setup();
    vi.mocked(api.renameCategory).mockResolvedValue();
    setup();
    const input = screen.getByDisplayValue('Services');
    await user.clear(input);
    await user.tab();
    expect(api.renameCategory).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Services')).toBeInTheDocument();
  });

  it('clicking the delete button calls onDelete with the category', async () => {
    const user = userEvent.setup();
    const { onDelete } = setup();
    await user.click(screen.getByRole('button', { name: /delete services/i }));
    expect(onDelete).toHaveBeenCalledWith(baseCategory);
  });

  it('labels the name input, scoped by category', () => {
    // Eight of these render on Settings and they are that page's entire axe
    // failure — which its existing a11y test never saw, because it scanned
    // before CategoriesEditor's fetch resolved.
    setup({ id: 1, name: 'Services', display_order: 0, icon: '🔧', bucket: null });
    expect(screen.getByLabelText('Name for Services')).toBeInTheDocument();
  });
  it('selecting Savings calls setCategoryBucket and onChange with the bucket', async () => {
    const user = userEvent.setup();
    vi.mocked(api.setCategoryBucket).mockResolvedValue();
    const { onChange } = setup();
    await user.selectOptions(screen.getByLabelText('Group for Services'), 'savings');
    await waitFor(() => {
      expect(api.setCategoryBucket).toHaveBeenCalledWith(42, 'savings');
      expect(onChange).toHaveBeenCalledWith({ ...baseCategory, bucket: 'savings' });
    });
  });

  it('restores the previous group when the API rejects', async () => {
    const user = userEvent.setup();
    vi.mocked(api.setCategoryBucket).mockRejectedValue(new Error('boom'));
    const { onChange } = setup({ ...baseCategory, bucket: 'needs' });
    await user.selectOptions(screen.getByLabelText('Group for Services'), 'wants');
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith({ ...baseCategory, bucket: 'needs' });
    });
  });

  it('reports a group change to onCategoriesChanged', async () => {
    const user = userEvent.setup();
    vi.mocked(api.setCategoryBucket).mockResolvedValue();
    const onCategoryChanged = vi.fn();
    render(<CategoryRow category={baseCategory} onChange={vi.fn()} onDelete={vi.fn()} onCategoryChanged={onCategoryChanged} />);
    await user.selectOptions(screen.getByLabelText('Group for Services'), 'needs');
    await waitFor(() => expect(onCategoryChanged).toHaveBeenCalledWith('group'));
  });
});

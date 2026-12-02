import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleSettingsPanel from './RuleSettingsPanel';
import * as api from '../api/budgetRule';

vi.mock('../api/budgetRule');

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listRuleSettings).mockResolvedValue([]);
  vi.mocked(api.saveRulePcts).mockResolvedValue();
});

async function setup(onSaved?: () => void) {
  const user = userEvent.setup();
  render(<RuleSettingsPanel onSaved={onSaved} />);
  await waitFor(() => expect(screen.getByLabelText('Needs %')).toHaveValue(50));
  return user;
}

async function type(user: ReturnType<typeof userEvent.setup>, label: string, v: string) {
  const el = screen.getByLabelText(label);
  await user.clear(el);
  if (v) await user.type(el, v);
}

describe('RuleSettingsPanel', () => {
  it('loads 50/30/20 when there are no saved rows', async () => {
    await setup();
    expect(screen.getByLabelText('Wants %')).toHaveValue(30);
    expect(screen.getByLabelText('Savings %')).toHaveValue(20);
    expect(screen.getByText(/Past months keep the split they were judged by/)).toBeInTheDocument();
  });

  it('saves an edited 60/20/20 split', async () => {
    const user = await setup();
    await type(user, 'Needs %', '60');
    await type(user, 'Wants %', '20');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.saveRulePcts).toHaveBeenCalledWith({ needs: 60, wants: 20, savings: 20 }),
    );
  });

  it('tells the app after a successful save, and not after a failed one', async () => {
    const onSaved = vi.fn();
    const user = await setup(onSaved);
    await type(user, 'Needs %', '60');
    await type(user, 'Wants %', '20');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    vi.mocked(api.saveRulePcts).mockRejectedValueOnce(new Error('nope'));
    await type(user, 'Wants %', '10');
    await type(user, 'Savings %', '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('nope');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('disables Save and says how far off when the split does not sum to 100', async () => {
    const user = await setup();
    await type(user, 'Savings %', '30');
    expect(screen.getByText('Must add up to 100 (now 110)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it.each([['blank', ''], ['negative', '-5'], ['fractional', '12.5']])(
    'disables Save for a %s value',
    async (_name, v) => {
      const user = await setup();
      await type(user, 'Needs %', v);
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    },
  );

  it('keeps inputs and Save disabled until the saved split has loaded', async () => {
    let resolve!: (v: never[]) => void;
    vi.mocked(api.listRuleSettings).mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<RuleSettingsPanel />);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByLabelText('Needs %')).toBeDisabled();
    resolve([]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
  });

  it('stays disabled and explains when the saved split fails to load', async () => {
    vi.mocked(api.listRuleSettings).mockRejectedValue(new Error('down'));
    render(<RuleSettingsPanel />);
    expect(await screen.findByText("Couldn't load your split — try again later.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByLabelText('Needs %')).toBeDisabled();
  });

  it('announces a save failure in a status region and clears it on edit', async () => {
    vi.mocked(api.saveRulePcts).mockRejectedValue(new Error('nope'));
    const user = await setup();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('nope');
    await type(user, 'Needs %', '45');
    expect(screen.queryByText('nope')).not.toBeInTheDocument();
  });
});

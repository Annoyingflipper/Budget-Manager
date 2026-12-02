import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GoalCard from '../components/GoalCard';
import { listGoals } from '../api/goals';
import { addGoal, updateGoal, deleteGoal, getRuleHistory } from '../api/goalsAdmin';
import { listRuleSettings, getRuleStartMonth } from '../api/budgetRule';
import type { RuleSettingsRow } from '../api/budgetRule';
import { incomeBase, pctsForMonth } from '../utils/budgetRule';
import { buildHistory, goalProgress } from '../utils/ruleHistory';
import type { HistoryRow } from '../utils/ruleHistory';
import { formatMoney } from '../utils/money';
import { formatMonth, formatMonthLabel } from '../utils/month';
import type { Currency } from '../utils/currency';
import type { Goal, HistoryInput, Income } from '../types';

type Props = {
  onBack: () => void;
  base: Currency;
  currentIncome: Income;
  /** Lets the app refresh the dashboard's goal picker after any change. */
  onGoalsChanged: () => void;
};

const SUGGESTIONS = [
  { name: 'Emergency fund', multiple: 6 },
  { name: 'Financial freedom', multiple: 150 },
] as const;

const STATE_LABEL: Record<HistoryRow['state'], string> = {
  met: 'On target',
  missed: 'Missed',
  'not-evaluated': 'Not evaluated',
  'in-progress': 'In progress',
};

const STATE_CLASS: Record<HistoryRow['state'], string> = {
  met: 'text-positive',
  missed: 'text-negative',
  'not-evaluated': 'text-muted',
  'in-progress': 'text-muted',
};

const splitLabel = (p: { needs: number; wants: number; savings: number }) =>
  `${p.needs}/${p.wants}/${p.savings}`;

// `base` is accepted for parity with the other pages; money formatting is USD-only today.
export default function Goals({ onBack, currentIncome, onGoalsChanged }: Props) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [settings, setSettings] = useState<RuleSettingsRow[]>([]);
  const [startMonth, setStartMonth] = useState<string | null | undefined>(undefined);
  const [history, setHistory] = useState<HistoryInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formTarget, setFormTarget] = useState('');
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const currentMonth = formatMonth(new Date());

  const fail = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : String(e));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [g, s, start] = await Promise.all([
          listGoals(), listRuleSettings(), getRuleStartMonth(),
        ]);
        if (cancelled) return;
        setGoals(g);
        setSettings(s);
        setStartMonth(start);
        if (start) {
          const h = await getRuleHistory(start, formatMonth(new Date()));
          if (!cancelled) setHistory(h);
        }
      } catch (e) {
        if (!cancelled) fail(e);
      }
    })();
    return () => { cancelled = true; };
  }, [fail]);

  const built = useMemo(
    () => (history ? buildHistory(history, settings, currentMonth) : null),
    [history, settings, currentMonth],
  );
  const todayPcts = pctsForMonth(settings, currentMonth);
  const income = incomeBase(currentIncome);

  async function create(name: string, targetAmount: number) {
    // One add in flight at a time: a double-tap would insert the goal twice.
    if (addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    setError(null);
    try {
      const created = await addGoal({ name, targetAmount });
      setGoals((list) => [...list, created]);
      onGoalsChanged();
    } catch (e) { fail(e); }
    finally { addingRef.current = false; setAdding(false); }
  }

  async function submitForm() {
    const name = formName.trim();
    const amount = Number(formTarget);
    if (!name || !Number.isFinite(amount) || amount <= 0) return;
    setFormOpen(false);
    setFormName('');
    setFormTarget('');
    await create(name, amount);
  }

  function openForm(name = '') {
    setFormName(name);
    setFormTarget('');
    setFormOpen(true);
  }

  function suggest(name: string, multiple: number) {
    if (income <= 0) { openForm(name); return; }
    void create(name, Math.round(income * multiple * 100) / 100);
  }

  const handleUpdate = useCallback(async (id: number, patch: { name?: string; targetAmount?: number }) => {
    setError(null);
    const previous = goals;
    setGoals(previous.map((g) => (g.id === id ? { ...g, ...patch } : g)));
    try {
      await updateGoal(id, patch);
      onGoalsChanged();
    } catch (e) {
      setGoals(previous);
      fail(e);
    }
  }, [goals, fail, onGoalsChanged]);

  const handleDelete = useCallback(async (id: number) => {
    setError(null);
    const previous = goals;
    setGoals(previous.filter((g) => g.id !== id));
    try {
      await deleteGoal(id);
      onGoalsChanged();
    } catch (e) {
      setGoals(previous);
      fail(e);
    }
  }, [goals, fail, onGoalsChanged]);

  const openSuggestions = SUGGESTIONS.filter(
    (s) => !goals.some((g) => g.name.toLowerCase() === s.name.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-2xl p-6 space-y-5">
      <header className="flex items-center gap-3">
        <button type="button" onClick={onBack} className="text-label text-muted hover:text-text">
          ← Back to budget
        </button>
      </header>

      <div>
        <h1 className="text-title">Goals</h1>
        <p className="text-muted text-body">What you are saving for, and how steadily.</p>
      </div>

      {error && <div role="alert" className="text-negative text-caption">{error}</div>}

      <section className="bg-card rounded-card p-4 grid grid-cols-2 gap-4" aria-label="Summary">
        {startMonth === null ? (
          <p className="col-span-2 text-body text-muted">
            Assign your categories in Settings to start tracking.
          </p>
        ) : (
          <>
            <div>
              <p className="text-caption text-muted">
                {startMonth ? `Invested since ${formatMonthLabel(startMonth)}` : 'Invested'}
              </p>
              <p className="text-heading">{built ? formatMoney(built.totalInvested) : '—'}</p>
            </div>
            <div>
              <p className="text-caption text-muted">Months in a row on target</p>
              <p className="text-heading" data-testid="streak">{built ? built.streak : '—'}</p>
            </div>
          </>
        )}
      </section>

      <section className="bg-card rounded-card p-4 space-y-3" aria-label="Goals">
        <h2 className="text-heading">Your goals</h2>
        {goals.map((g) => (
          <GoalCard
            key={g.id}
            goal={g}
            progress={history ? goalProgress(history, g.id) : 0}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
          />
        ))}

        {openSuggestions.length > 0 && !formOpen && (
          <div className="space-y-1.5">
            {openSuggestions.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => suggest(s.name, s.multiple)}
                disabled={adding}
                className="w-full text-left text-label text-muted bg-bg rounded-control px-2.5 py-1.5 disabled:opacity-50"
              >
                {income > 0
                  ? `${s.name} — ${s.multiple}× income (${formatMoney(Math.round(income * s.multiple * 100) / 100)})`
                  : `${s.name} — ${s.multiple}× income`}
              </button>
            ))}
          </div>
        )}

        {formOpen ? (
          <form
            className="space-y-2"
            onSubmit={(e) => { e.preventDefault(); void submitForm(); }}
          >
            <input
              autoFocus
              type="text"
              aria-label="Goal name"
              placeholder="Goal name"
              value={formName}
              maxLength={60}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full px-2 py-1 border border-highlight rounded-control bg-card text-body"
            />
            <input
              type="number"
              aria-label="Target amount"
              placeholder="Target amount"
              value={formTarget}
              min={0}
              onChange={(e) => setFormTarget(e.target.value)}
              className="w-full px-2 py-1 border border-highlight rounded-control bg-card text-body"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={adding} className="text-label bg-text text-card rounded-control px-3 py-1.5 disabled:opacity-50">
                Save
              </button>
              <button type="button" onClick={() => setFormOpen(false)} className="text-label text-muted px-3 py-1.5">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => openForm()}
            className="w-full text-label text-muted bg-bg rounded-control px-2.5 py-1.5"
            style={{ border: '1px dashed var(--dashed)' }}
          >
            Add goal
          </button>
        )}
      </section>

      {built && built.rows.length > 0 && (
        <section className="bg-card rounded-card p-4 space-y-2" aria-label="History">
          <h2 className="text-heading">History</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead>
                <tr className="text-caption text-muted text-left">
                  <th scope="col" className="py-1 pr-2">Month</th>
                  <th scope="col" className="py-1 pr-2">Needs %</th>
                  <th scope="col" className="py-1 pr-2">Wants %</th>
                  <th scope="col" className="py-1 pr-2">Savings %</th>
                  <th scope="col" className="py-1">Result</th>
                </tr>
              </thead>
              <tbody>
                {built.rows.map((r) => {
                  const differs = splitLabel(r.pcts) !== splitLabel(todayPcts);
                  return (
                    <tr key={r.month}>
                      <td className="py-1 pr-2">
                        {formatMonthLabel(r.month)}
                        {differs && <div className="text-caption text-muted">{splitLabel(r.pcts)}</div>}
                      </td>
                      <td className="py-1 pr-2">{r.actualPct ? `${r.actualPct.needs}%` : '—'}</td>
                      <td className="py-1 pr-2">{r.actualPct ? `${r.actualPct.wants}%` : '—'}</td>
                      <td className="py-1 pr-2">{r.actualPct ? `${r.actualPct.savings}%` : '—'}</td>
                      <td className={`py-1 ${STATE_CLASS[r.state]}`}>{STATE_LABEL[r.state]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

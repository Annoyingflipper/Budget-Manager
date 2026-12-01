import { formatMoney } from '../utils/money';
import type { Bucket } from '../types';
import type { BucketResult, MonthEvaluation } from '../utils/budgetRule';

const ROWS: { bucket: Bucket; label: string }[] = [
  { bucket: 'needs', label: 'Needs' },
  { bucket: 'wants', label: 'Wants' },
  { bucket: 'savings', label: 'Savings' },
];

function statusText(r: BucketResult): { text: string; flagged: boolean } {
  if (r.status === 'over') return { text: `over by ${formatMoney(r.gap)}`, flagged: true };
  if (r.status === 'short') return { text: `missing ${formatMoney(r.gap)}`, flagged: true };
  return { text: r.bucket === 'savings' ? 'on track' : `${formatMoney(r.gap)} left`, flagged: false };
}

type Props = {
  evaluation: MonthEvaluation;
  monthLabel: string;
  onOpenSettings: () => void;
};

export default function BudgetRulePanel({ evaluation, monthLabel, onOpenSettings }: Props) {
  if (!evaluation.evaluated) {
    return (
      <section data-testid="budget-rule-panel" className="bg-card rounded-card px-4 py-2.5 mb-3 text-label text-muted">
        Set this month&apos;s income to see your 50/30/20.
      </section>
    );
  }
  const { pcts, income, buckets, unassignedCount } = evaluation;
  return (
    <section data-testid="budget-rule-panel" className="bg-card rounded-card p-4 mb-3">
      <div className="flex justify-between items-baseline mb-2">
        <h2 className="text-heading">
          {pcts.needs} / {pcts.wants} / {pcts.savings} — {monthLabel}
        </h2>
        <span className="text-label text-muted">Income {formatMoney(income)}</span>
      </div>
      <ul className="space-y-1.5">
        {ROWS.map(({ bucket, label }) => {
          const r = buckets[bucket];
          const s = statusText(r);
          return (
            <li key={bucket} data-testid={`rule-row-${bucket}`} className="grid grid-cols-[5rem_1fr_auto] gap-2 items-baseline">
              <span className="text-label">{label}</span>
              <span className="text-money text-muted">
                {formatMoney(r.actual)} / {formatMoney(r.limit)}
                <span className="text-caption block">Plan {formatMoney(r.planned)}</span>
              </span>
              <span className={`text-label ${s.flagged ? 'text-negative' : 'text-positive'}`}>{s.text}</span>
            </li>
          );
        })}
      </ul>
      {unassignedCount > 0 && (
        <button type="button" onClick={onOpenSettings} className="mt-2 text-label text-muted underline">
          {unassignedCount} {unassignedCount === 1 ? 'category has' : 'categories have'} no group — assign in Settings
        </button>
      )}
    </section>
  );
}

export function BudgetRuleInvite({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <section data-testid="budget-rule-invite" className="bg-card rounded-card px-4 py-2.5 mb-3 flex justify-between items-center gap-3">
      <span className="text-label">
        Track the 50/30/20 rule — assign your categories to Needs, Wants or Savings.
      </span>
      <button
        type="button"
        onClick={onOpenSettings}
        className="bg-card border border-highlight rounded-control px-2.5 py-1 text-label"
      >
        Set it up
      </button>
    </section>
  );
}

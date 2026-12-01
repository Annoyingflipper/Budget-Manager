import type { Bucket } from '../types';
import type { BucketStatus } from '../utils/budgetRule';

const LABEL: Record<Bucket, string> = { needs: 'Needs', wants: 'Wants', savings: 'Savings' };

type Props = { bucket?: Bucket | null; status?: BucketStatus };

/** Group chip beside a category name. Red states also carry the word, never colour alone. */
export default function GroupChip({ bucket, status }: Props) {
  if (!bucket) return null;
  const flagged = status === 'over' || status === 'short';
  return (
    <span
      className={`text-caption rounded-chip px-1.5 py-0.5 bg-bg ${flagged ? 'text-negative' : 'text-muted'}`}
    >
      {flagged ? `${LABEL[bucket]} · ${status}` : LABEL[bucket]}
    </span>
  );
}

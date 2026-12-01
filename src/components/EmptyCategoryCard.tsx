import GroupChip from './GroupChip';
import type { Bucket } from '../types';
import type { BucketStatus } from '../utils/budgetRule';

type Props = {
  categoryName: string;
  categoryIcon: string;
  onAddFirst: () => void;
  bucket?: Bucket | null;
  bucketStatus?: BucketStatus;
};

export default function EmptyCategoryCard({ categoryName, categoryIcon, onAddFirst, bucket, bucketStatus }: Props) {
  return (
    <section
      className="rounded-card p-4 mb-3 text-center bg-card/50"
      style={{ border: '2px dashed var(--dashed)' }}
    >
      <div className="text-heading mb-0.5">{categoryIcon}</div>
      <div className="text-heading">{categoryName}</div>
      <GroupChip bucket={bucket} status={bucketStatus} />
      <div className="text-caption text-muted">Nothing here yet</div>
      <button
        type="button"
        onClick={onAddFirst}
        className="mt-1.5 bg-card border border-highlight rounded-control px-2.5 py-1 text-label"
      >
        + Add first {categoryName.toLowerCase().split(' ')[0]}
      </button>
    </section>
  );
}

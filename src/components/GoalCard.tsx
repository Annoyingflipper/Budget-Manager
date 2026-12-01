import { useState } from 'react';
import { formatMoney } from '../utils/money';
import type { Goal } from '../types';

type Props = {
  goal: Goal;
  /** Σ actual savings linked to this goal, in the base currency. */
  progress: number;
  onUpdate: (id: number, patch: { name?: string; targetAmount?: number }) => void;
  onDelete: (id: number) => void;
};

export default function GoalCard({ goal, progress, onUpdate, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(goal.name);
  const [target, setTarget] = useState(String(goal.targetAmount));

  const percent = goal.targetAmount > 0
    ? Math.min(100, Math.max(0, Math.round((progress / goal.targetAmount) * 100)))
    : 0;

  function startEdit() {
    setName(goal.name);
    setTarget(String(goal.targetAmount));
    setEditing(true);
  }

  function save() {
    const trimmed = name.trim();
    const amount = Number(target);
    if (!trimmed || !Number.isFinite(amount) || amount <= 0) return;
    const patch: { name?: string; targetAmount?: number } = {};
    if (trimmed !== goal.name) patch.name = trimmed;
    if (amount !== goal.targetAmount) patch.targetAmount = amount;
    if (Object.keys(patch).length > 0) onUpdate(goal.id, patch);
    setEditing(false);
  }

  function remove() {
    if (window.confirm(
      `Delete ${goal.name}? Expenses linked to it stay, they just stop counting toward a goal.`,
    )) {
      onDelete(goal.id);
    }
  }

  if (editing) {
    return (
      <div className="bg-bg rounded-control p-3 space-y-2">
        <input
          type="text"
          aria-label="Goal name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          className="w-full px-2 py-1 border border-highlight rounded-control bg-card text-body"
        />
        <input
          type="number"
          aria-label="Target amount"
          value={target}
          min={0}
          onChange={(e) => setTarget(e.target.value)}
          className="w-full px-2 py-1 border border-highlight rounded-control bg-card text-body"
        />
        <div className="flex gap-2">
          <button type="button" onClick={save} className="text-label bg-text text-card rounded-control px-3 py-1.5">
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-label text-muted px-3 py-1.5">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-bg rounded-control p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-heading">{goal.icon}</span>
        <span className="text-label flex-1 min-w-0 truncate">{goal.name}</span>
        <button
          type="button"
          onClick={startEdit}
          aria-label={`Edit ${goal.name}`}
          className="text-caption text-muted px-1.5 py-1"
        >
          Edit
        </button>
        <button
          type="button"
          onClick={remove}
          aria-label={`Delete ${goal.name}`}
          className="text-caption text-muted px-1.5 py-1"
        >
          Delete
        </button>
      </div>
      <p className="text-body">{`${formatMoney(progress)} of ${formatMoney(goal.targetAmount)}`}</p>
      <div
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 w-full rounded-full bg-highlight overflow-hidden"
      >
        <div className="h-full bg-positive" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { renameCategory, setCategoryBucket, setCategoryIcon } from '../api/categories';
import EmojiPicker from './EmojiPicker';
import { useIsMobile } from '../hooks/useIsMobile';
import type { Bucket, Category } from '../types';

type Props = {
  category: Category;
  onChange: (next: Category) => void;
  onDelete: (category: Category) => void;
  onCategoryChanged?: (action: 'renamed' | 'icon' | 'group') => void;
  dragHandleLabel?: string;
};

export default function CategoryRow({
  category,
  onChange,
  onDelete,
  onCategoryChanged,
  dragHandleLabel,
}: Props) {
  const [name, setName] = useState(category.name);
  const [pickerOpen, setPickerOpen] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => setName(category.name), [category.name]);

  async function saveName() {
    const next = name.trim();
    if (!next) { setName(category.name); return; }
    if (next === category.name) return;
    const previous = category;
    onChange({ ...category, name: next });
    try {
      await renameCategory(category.id, next);
      onCategoryChanged?.('renamed');
    } catch {
      onChange(previous);
      setName(previous.name);
    }
  }

  async function pickIcon(emoji: string) {
    setPickerOpen(false);
    if (emoji === category.icon) return;
    const previous = category;
    onChange({ ...category, icon: emoji });
    try {
      await setCategoryIcon(category.id, emoji);
      onCategoryChanged?.('icon');
    } catch {
      onChange(previous);
    }
  }

  async function pickGroup(value: string) {
    const bucket = (value || null) as Bucket | null;
    if (bucket === category.bucket) return;
    const previous = category;
    onChange({ ...category, bucket });
    try {
      await setCategoryBucket(category.id, bucket);
      onCategoryChanged?.('group');
    } catch {
      onChange(previous);
    }
  }

  const groupSelect = (
    <select
      value={category.bucket ?? ''}
      onChange={(e) => pickGroup(e.target.value)}
      aria-label={`Group for ${category.name}`}
      className={`px-2 py-1 border border-highlight rounded-control bg-card text-body ${isMobile ? 'col-span-4 w-full' : ''}`}
    >
      <option value="">No group</option>
      <option value="needs">Needs</option>
      <option value="wants">Wants</option>
      <option value="savings">Savings</option>
    </select>
  );

  return (
    <div
      className="grid items-center gap-2 bg-bg rounded-control p-2"
      style={{ gridTemplateColumns: isMobile ? '24px 32px 1fr 28px' : '24px 32px 1fr 120px 28px' }}
    >
      <button
        type="button"
        aria-label={dragHandleLabel ?? 'Drag handle'}
        className="text-muted cursor-grab text-body"
        draggable
      >
        ⋮⋮
      </button>
      <div className="relative">
        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label={`Change icon for ${category.name}`}
          className="text-heading hover:bg-card rounded-control w-full text-center"
        >
          {category.icon}
        </button>
        {pickerOpen && (
          <div className="absolute z-10 mt-1">
            <EmojiPicker onPick={pickIcon} onClose={() => setPickerOpen(false)} />
          </div>
        )}
      </div>
      <input
        type="text"
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        aria-label={`Name for ${category.name}`}
        className="w-full px-2 py-1 border border-highlight rounded-control bg-card text-body"
      />
      {!isMobile && groupSelect}
      <button
        type="button"
        onClick={() => onDelete(category)}
        aria-label={`Delete ${category.name}`}
        className="text-muted hover:text-negative"
      >
        🗑
      </button>
      {isMobile && groupSelect}
    </div>
  );
}

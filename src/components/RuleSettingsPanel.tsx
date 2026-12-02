import { useEffect, useState } from 'react';
import { listRuleSettings, saveRulePcts } from '../api/budgetRule';
import { DEFAULT_PCTS, pctsForMonth } from '../utils/budgetRule';
import { formatMonth } from '../utils/month';

type Field = 'needs' | 'wants' | 'savings';
const FIELDS: { key: Field; label: string }[] = [
  { key: 'needs', label: 'Needs %' },
  { key: 'wants', label: 'Wants %' },
  { key: 'savings', label: 'Savings %' },
];

const LOAD_ERROR = "Couldn't load your split — try again later.";

/** A whole number 0-100, or null when the text is anything else. */
function parsePct(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n <= 100 ? n : null;
}

type Props = {
  /** Called after a successful save so the dashboard can re-read the split. */
  onSaved?: () => void;
};

export default function RuleSettingsPanel({ onSaved }: Props) {
  const [values, setValues] = useState<Record<Field, string>>({
    needs: String(DEFAULT_PCTS.needs),
    wants: String(DEFAULT_PCTS.wants),
    savings: String(DEFAULT_PCTS.savings),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await listRuleSettings();
        if (cancelled) return;
        const p = pctsForMonth(rows, formatMonth(new Date()));
        setValues({ needs: String(p.needs), wants: String(p.wants), savings: String(p.savings) });
        setLoaded(true);
      } catch (e) {
        if (!cancelled) setError(LOAD_ERROR);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const parsed = FIELDS.map((f) => parsePct(values[f.key]));
  const allValid = parsed.every((n) => n !== null);
  const sum = allValid ? (parsed as number[]).reduce((a, b) => a + b, 0) : null;
  const canSave = loaded && allValid && sum === 100 && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await saveRulePcts({
        needs: parsed[0] as number,
        wants: parsed[1] as number,
        savings: parsed[2] as number,
      });
      setSaved(true);
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="bg-card rounded-card p-4">
      <div className="text-heading">50 / 30 / 20</div>
      <div className="text-muted text-caption mb-2">
        Changes apply from this month on. Past months keep the split they were judged by.
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="text-label">{f.label}</span>
            <input
              type="number"
              inputMode="numeric"
              step={1}
              min={0}
              max={100}
              value={values[f.key]}
              disabled={!loaded}
              onChange={(e) => { setSaved(false); setError(null); setValues((v) => ({ ...v, [f.key]: e.target.value })); }}
              aria-label={f.label}
              className="block w-24 mt-1 px-2 py-1 border border-highlight rounded-control bg-bg text-body"
            />
          </label>
        ))}
        <button
          type="button"
          onClick={save}
          disabled={!canSave}
          className="text-label bg-bg rounded-control px-3 py-1.5 disabled:opacity-50"
        >
          Save
        </button>
      </div>
      <div role="status" aria-live="polite">
        {loaded && allValid && sum !== 100 && (
          <div className="text-negative text-caption mt-2">Must add up to 100 (now {sum})</div>
        )}
        {loaded && !allValid && (
          <div className="text-negative text-caption mt-2">Each value must be a whole number from 0 to 100.</div>
        )}
        {error && <div className="text-negative text-caption mt-2">{error}</div>}
        {saved && <div className="text-positive text-caption mt-2">Saved.</div>}
      </div>
    </section>
  );
}

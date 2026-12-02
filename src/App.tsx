import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import AuthGate from './auth/AuthGate';
import { ThemeProvider } from './theme/ThemeProvider';
import ErrorBoundary from './components/ErrorBoundary';
import AppShell from './components/AppShell';
import Toolbar from './components/Toolbar';
import BalanceHero from './components/BalanceHero';
import IncomeSummary from './components/IncomeSummary';
import StillToPay from './components/StillToPay';
import ComingUp from './components/ComingUp';
import UnresolvedRatesNotice from './components/UnresolvedRatesNotice';
import CategoryTable from './components/CategoryTable';
import GrandTotals from './components/GrandTotals';
import Toast from './components/Toast';
import ChangelogModal from './components/ChangelogModal';
import TotalAvailable from './components/TotalAvailable';
import { getBudget, listMonths, rolloverMonth, deleteMonth } from './api/budget';
import { getLastSeenChangelogVersion, setLastSeenChangelogVersion, getBaseCurrency } from './api/userPrefs';
import { listAccounts } from './api/accounts';
import { listGoals } from './api/goals';
import { listRuleSettings, getRuleStartMonth } from './api/budgetRule';
import type { RuleSettingsRow } from './api/budgetRule';
import { evaluateMonth, isInRuleRange, pctsForMonth } from './utils/budgetRule';
import BudgetRulePanel, { BudgetRuleInvite } from './components/BudgetRulePanel';
import { listRates, ensureTodayRates } from './api/rates';
import { listAttachments } from './api/attachments';
import { todayISO } from './utils/date';
import { CHANGELOG, LATEST_VERSION } from './changelog';
import { formatMonth, formatMonthLabel, nextMonth, prevMonth } from './utils/month';
import type { Currency } from './utils/currency';
import type { RateRow } from './utils/rates';
import type { Account, Attachment, Budget, CategoryWithItems, Goal, Income } from './types';
import type { Page } from './navigation';

// Split out of the initial bundle: each is reached by an explicit click and
// drags in heavy children (charts, the emoji picker, the rates panel) that
// the dashboard never needs.
const Settings = lazy(() => import('./pages/Settings'));
const Insights = lazy(() => import('./pages/Insights'));
const Accounts = lazy(() => import('./pages/Accounts'));
const Goals = lazy(() => import('./pages/Goals'));

type CategoryAction = 'added' | 'renamed' | 'icon' | 'deleted' | 'reordered' | 'group';

const TOAST_COPY: Record<CategoryAction, string> = {
  added: 'Category added.',
  renamed: 'Category renamed.',
  icon: 'Icon updated.',
  deleted: 'Category deleted.',
  reordered: 'Order saved.',
  group: 'Group updated.',
};

function BudgetApp() {
  const [selectedMonth, setSelectedMonth] = useState<string>(formatMonth(new Date()));
  const [latestMonth, setLatestMonth] = useState<string | null>(null);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<Page>('budget');
  const [bootstrapped, setBootstrapped] = useState(false);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [ruleSettings, setRuleSettings] = useState<RuleSettingsRow[]>([]);
  const [ruleStartMonth, setRuleStartMonth] = useState<string | null | undefined>(undefined); // undefined = not loaded (or failed): show neither panel nor invite
  const [goals, setGoals] = useState<Goal[]>([]);
  const [baseCurrency, setBaseCurrency] = useState<Currency>('USD');

  useEffect(() => {
    let cancelled = false;
    listMonths()
      .then((months) => {
        if (cancelled) return;
        const initial = months[0] ?? formatMonth(new Date());
        setSelectedMonth(initial);
        setLatestMonth(months[0] ?? null);
        setBootstrapped(true);
      })
      .catch((e) => { if (!cancelled) setError(e?.message ?? String(e)); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!bootstrapped) return;
    let cancelled = false;
    getBudget(selectedMonth)
      .then((b) => { if (!cancelled) setBudget(b); })
      .catch((e) => { if (!cancelled) setError(e?.message ?? String(e)); });
    listMonths()
      .then((months) => { if (!cancelled) setLatestMonth(months[0] ?? null); })
      .catch(() => { /* non-fatal */ });
    return () => { cancelled = true; };
  }, [selectedMonth, bootstrapped, refreshCounter]);

  useEffect(() => {
    let cancelled = false;
    getLastSeenChangelogVersion()
      .then((v) => {
        if (cancelled) return;
        if (v !== LATEST_VERSION) setChangelogOpen(true);
      })
      .catch(() => { /* non-fatal */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // All of these are non-fatal: an accounts or rates problem must never stop
    // the budget itself from rendering.
    listAccounts()
      .then((a) => { if (!cancelled) setAccounts(a); })
      .catch(() => { /* non-fatal */ });
    listGoals()
      .then((g) => { if (!cancelled) setGoals(g); })
      .catch(() => { /* non-fatal */ });
    listRuleSettings()
      .then((r) => { if (!cancelled) setRuleSettings(r); })
      .catch(() => { /* non-fatal */ });
    getRuleStartMonth()
      .then((m) => { if (!cancelled) setRuleStartMonth(m); })
      .catch(() => { /* non-fatal */ });
    getBaseCurrency()
      .then((c) => { if (!cancelled) setBaseCurrency(c); })
      .catch(() => { /* non-fatal */ });
    listRates()
      .then(async (r) => {
        if (cancelled) return;
        setRates(r);
        const topped = await ensureTodayRates(r);
        if (!cancelled) setRates(topped);
      })
      .catch(() => { /* non-fatal */ });
    return () => { cancelled = true; };
  }, [refreshCounter]);

  const reloadAttachments = useCallback(() => {
    if (!budget) return;
    const ids = budget.categories.flatMap((c) => c.items).map((i) => i.id);
    listAttachments(ids)
      .then(setAttachments)
      .catch(() => { /* non-fatal: rows simply show no receipts */ });
  }, [budget]);

  useEffect(() => { reloadAttachments(); }, [reloadAttachments]);

  const updateIncomeLocal = useCallback((patch: Partial<Income>) => {
    setBudget((b) => (b ? { ...b, income: { ...b.income, ...patch } } : b));
  }, []);

  const updateCategoryLocal = useCallback(
    (id: number, next: CategoryWithItems) => {
      setBudget((b) =>
        b ? { ...b, categories: b.categories.map((c) => (c.id === id ? next : c)) } : b
      );
    },
    [],
  );

  const handlePrev = useCallback(() => {
    setSelectedMonth((m) => prevMonth(m));
  }, []);

  const handleNext = useCallback(() => {
    setSelectedMonth((m) => nextMonth(m));
  }, []);

  const handleRollover = useCallback(async () => {
    const target = nextMonth(selectedMonth);
    const label = formatMonthLabel(target);
    const fromLabel = formatMonthLabel(selectedMonth);
    const confirmed = window.confirm(
      `Start ${label}? This copies item names and projected values from ${fromLabel}. Actuals start at zero.`,
    );
    if (!confirmed) return;
    try {
      await rolloverMonth(selectedMonth, target);
      setSelectedMonth(target);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('already has data')) {
        setSelectedMonth(target);
        return;
      }
      setError(msg);
    }
  }, [selectedMonth]);

  const handleDelete = useCallback(async () => {
    const label = formatMonthLabel(selectedMonth);
    const confirmed = window.confirm(
      `Delete ${label}? This permanently removes all income and line items for that month.`,
    );
    if (!confirmed) return;
    try {
      await deleteMonth(selectedMonth);
      setSelectedMonth(prevMonth(selectedMonth));
      setRefreshCounter((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [selectedMonth]);

  const handleCategoriesChanged = useCallback((action: CategoryAction) => {
    setRefreshCounter((n) => n + 1);
    setToast({ message: TOAST_COPY[action], type: 'success' });
  }, []);

  // The split lives in App's ruleSettings; re-read it so the dashboard and the
  // Goals page never judge a month by different splits.
  const handleRuleSaved = useCallback(() => setRefreshCounter((n) => n + 1), []);

  const dismissChangelog = useCallback(async () => {
    setChangelogOpen(false);
    try { await setLastSeenChangelogVersion(LATEST_VERSION); }
    catch { /* non-fatal */ }
  }, []);

  const inRuleRange = ruleStartMonth !== undefined && isInRuleRange(selectedMonth, ruleStartMonth);
  const ruleEvaluation = budget && inRuleRange
    ? evaluateMonth(budget.categories, budget.income, pctsForMonth(ruleSettings, selectedMonth))
    : null;

  if (error) return <div className="p-8 text-negative">Error: {error}</div>;
  if (!budget) return <div className="p-8 text-muted">Loading budget…</div>;

  return (
    <>
      <ErrorBoundary>
        <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}>
          <AppShell page={page} onNavigate={setPage}>
            {page === 'settings' ? (
              <Settings
                onBack={() => setPage('budget')}
                onCategoriesChanged={handleCategoriesChanged}
                onOpenChangelog={() => setChangelogOpen(true)}
                onRuleSaved={handleRuleSaved}
              />
            ) : page === 'accounts' ? (
              <Accounts onBack={() => setPage('budget')} base={baseCurrency} />
            ) : page === 'goals' ? (
              <Goals
                onBack={() => setPage('budget')}
                base={baseCurrency}
                // The goal suggestions are sized from income. Only the current
                // calendar month's income is on hand; for any other selected
                // month pass zeros rather than fetch more, and the page asks
                // for an amount instead of suggesting a wrong one.
                currentIncome={
                  selectedMonth === formatMonth(new Date())
                    ? budget.income
                    : { projected: 0, actual: 0 }
                }
                onGoalsChanged={() => setRefreshCounter((n) => n + 1)}
              />
            ) : page === 'insights' ? (
              <Insights
                selectedMonth={selectedMonth}
                budget={budget}
                onBack={() => setPage('budget')}
                base={baseCurrency}
              />
            ) : (
              <>
                <Toolbar
                  selectedMonth={selectedMonth}
                  latestMonth={latestMonth}
                  onPrev={handlePrev}
                  onNext={handleNext}
                  onRollover={handleRollover}
                  canDelete={selectedMonth > formatMonth(new Date())}
                  onDelete={handleDelete}
                />
                <BalanceHero income={budget.income} categories={budget.categories} />
                <TotalAvailable
                  accounts={accounts}
                  rates={rates}
                  base={baseCurrency}
                  date={todayISO()}
                  compact
                  onOpen={() => setPage('accounts')}
                />
                <IncomeSummary
                  income={budget.income}
                  periodMonth={selectedMonth}
                  onChange={updateIncomeLocal}
                />
                {ruleEvaluation ? (
                  <BudgetRulePanel
                    evaluation={ruleEvaluation}
                    monthLabel={formatMonthLabel(selectedMonth)}
                    onOpenSettings={() => setPage('settings')}
                  />
                ) : ruleStartMonth === null && selectedMonth === formatMonth(new Date()) ? (
                  <BudgetRuleInvite onOpenSettings={() => setPage('settings')} />
                ) : null}
                <StillToPay categories={budget.categories} />
                <ComingUp
                  categories={budget.categories}
                  accounts={accounts}
                  rates={rates}
                  base={baseCurrency}
                  month={selectedMonth}
                />
                <UnresolvedRatesNotice
                  categories={budget.categories}
                  onOpenRates={() => setPage('accounts')}
                />
                {budget.categories.map((c) => (
                  <CategoryTable
                    key={c.id}
                    category={c}
                    periodMonth={selectedMonth}
                    onCategoryChange={(next) => updateCategoryLocal(c.id, next)}
                    base={baseCurrency}
                    rates={rates}
                    attachments={attachments}
                    onAttachmentsChange={reloadAttachments}
                    goals={goals}
                    bucket={ruleEvaluation ? c.bucket : undefined}
                    bucketStatus={
                      ruleEvaluation && ruleEvaluation.evaluated && c.bucket
                        ? ruleEvaluation.buckets[c.bucket].status
                        : undefined
                    }
                  />
                ))}
                <GrandTotals categories={budget.categories} />
              </>
            )}
          </AppShell>
        </Suspense>
      </ErrorBoundary>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onDismiss={() => setToast(null)}
        />
      )}
      {changelogOpen && (
        <ChangelogModal
          entry={CHANGELOG[0]}
          onDismiss={dismissChangelog}
          showAllAfter={CHANGELOG.slice(1)}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <>
      <AuthGate>
        <ThemeProvider>
          <BudgetApp />
        </ThemeProvider>
      </AuthGate>
      <Analytics />
      <SpeedInsights />
    </>
  );
}

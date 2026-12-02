import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../fixtures/test';
import { admin, getTestUserId } from '../support/supabaseAdmin';
import { env } from '../support/env';
import { reseedTestUser } from '../support/seed';
import { INCOME, ITEMS_CURRENT, MONTH_CURRENT, DEFAULT_CATEGORIES } from '../data/baseline';
import { monthLabel } from '../support/months';

// Bucket assignments, the split and rule_start_month are global to the shared
// test user, so this file runs in its own chained project (playwright.config.ts)
// and the tests inside it build on one another.
test.describe.configure({ mode: 'serial' });

const usd = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

// Expected figures come from the seed, not literals. Grouping used below:
// Services + Taxes -> Needs, Entertainment -> Wants, Savings or Investments -> Savings.
const income = INCOME[MONTH_CURRENT].actual;
const sumActual = (cats: string[]) =>
  ITEMS_CURRENT.filter((i) => cats.includes(i.category)).reduce((a, i) => a + i.actual, 0);
const needsActual = sumActual(['Services', 'Taxes']);
const wantsActual = sumActual(['Entertainment']);
const savingsActual = sumActual(['Savings or Investments']);

async function resetRuleState(): Promise<void> {
  const uid = await getTestUserId(env.E2E_USER_EMAIL);
  const steps = [
    await admin.from('categories').update({ bucket: null }).eq('user_id', uid),
    await admin.from('budget_rule_settings').delete().eq('user_id', uid),
    await admin.from('user_preferences').update({ rule_start_month: null }).eq('user_id', uid),
  ];
  // A silently failed reset leaks state into the chained rollover/delete-month projects.
  for (const { error } of steps) if (error) throw new Error(`resetRuleState: ${error.message}`);
}

test.describe('50/30/20 rule @regression', () => {
  test.beforeAll(async () => {
    // Deterministic start even if a previous run was interrupted.
    await reseedTestUser();
  });
  test.afterAll(async () => {
    await resetRuleState();
  });

  test('offers the rule before any category has a group', async ({ dashboardPage }) => {
    await dashboardPage.goto();
    await expect(dashboardPage.ruleInvite).toBeVisible();
    await expect(dashboardPage.ruleInvite).toContainText('Track the 50/30/20 rule');
    await expect(dashboardPage.rulePanel).toHaveCount(0);
  });

  test('assigning groups in Settings shows the panel with the right figures', async ({
    dashboardPage,
    settingsPage,
  }) => {
    await dashboardPage.goto();
    await dashboardPage.header.openSettings();
    await expect(settingsPage.heading).toBeVisible();
    await expect(settingsPage.groupSelect('Services')).toBeVisible();

    await settingsPage.assignGroup('Services', 'Needs');
    await settingsPage.assignGroup('Taxes', 'Needs');
    await settingsPage.assignGroup('Entertainment', 'Wants');
    await settingsPage.assignGroup('Savings or Investments', 'Savings');

    await settingsPage.backButton.click();
    await expect(dashboardPage.rulePanel).toBeVisible();
    await expect(dashboardPage.ruleInvite).toHaveCount(0);
    await expect(dashboardPage.rulePanel.getByRole('heading')).toHaveText(
      `50 / 30 / 20 — ${monthLabel(MONTH_CURRENT)}`,
    );

    const needsLimit = (income * 50) / 100;
    const wantsLimit = (income * 30) / 100;
    const savingsLimit = (income * 20) / 100;
    await expect(dashboardPage.ruleRow('needs')).toContainText(
      `${usd(needsActual)} / ${usd(needsLimit)}`,
    );
    await expect(dashboardPage.ruleRow('needs')).toContainText(`${usd(needsLimit - needsActual)} left`);
    await expect(dashboardPage.ruleRow('wants')).toContainText(
      `${usd(wantsActual)} / ${usd(wantsLimit)}`,
    );
    await expect(dashboardPage.ruleRow('wants')).toContainText(`${usd(wantsLimit - wantsActual)} left`);
    await expect(dashboardPage.ruleRow('savings')).toContainText(
      `${usd(savingsActual)} / ${usd(savingsLimit)}`,
    );
    // Nothing saved in the seed, so the savings target is missed in full.
    await expect(dashboardPage.ruleRow('savings')).toContainText(
      `missing ${usd(savingsLimit - savingsActual)}`,
    );
    // Four of the eight default categories were left without a group.
    const unassigned = DEFAULT_CATEGORIES.length - 4;
    await expect(dashboardPage.rulePanel).toContainText(`${unassigned} categories have no group`);
  });

  test('saving a custom split drives the dashboard heading without a reload', async ({
    dashboardPage,
    settingsPage,
  }) => {
    await dashboardPage.goto();
    await dashboardPage.header.openSettings();
    await expect(settingsPage.heading).toBeVisible();
    await expect(settingsPage.page.getByLabel('Needs %')).toBeEnabled();

    await settingsPage.saveSplit(60, 20, 20);
    await expect(settingsPage.page.getByText('Saved.')).toBeVisible();

    // Navigate in-app on purpose: a reload re-reads everything and would hide
    // a dashboard that keeps judging by the old split until the next load.
    await dashboardPage.page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: /Budget/ })
      .click();
    await expect(dashboardPage.rulePanel.getByRole('heading')).toHaveText(
      `60 / 20 / 20 — ${monthLabel(MONTH_CURRENT)}`,
    );
    await expect(dashboardPage.ruleRow('needs')).toContainText(`/ ${usd((income * 60) / 100)}`);
  });

  test('the saved split persists across a reload', async ({ dashboardPage }) => {
    // A separate check from the one above: this one is about storage, that
    // one is about the app propagating the change.
    await dashboardPage.goto();
    await expect(dashboardPage.rulePanel.getByRole('heading')).toHaveText(
      `60 / 20 / 20 — ${monthLabel(MONTH_CURRENT)}`,
    );
    await expect(dashboardPage.ruleRow('needs')).toContainText(`/ ${usd((income * 60) / 100)}`);
  });

  test('the dashboard with the panel has no serious or critical a11y violations', async ({
    dashboardPage,
  }) => {
    await dashboardPage.goto();
    await expect(dashboardPage.rulePanel).toBeVisible();
    await expect(dashboardPage.page.locator('[data-testid^="line-item-"]').first()).toBeVisible();

    const results = await new AxeBuilder({ page: dashboardPage.page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
  });
});

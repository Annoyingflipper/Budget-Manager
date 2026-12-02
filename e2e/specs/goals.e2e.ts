import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../fixtures/test';
import { admin, getTestUserId } from '../support/supabaseAdmin';
import { env } from '../support/env';
import { reseedTestUser } from '../support/seed';
import { GoalsPage } from '../pages/GoalsPage';
import { INCOME, MONTH_CURRENT } from '../data/baseline';
import { addMonths, monthLabel } from '../support/months';

// Goals, category buckets, the split and rule_start_month are global to the
// shared test user, and the last test rolls a month over — so this file runs
// in its own chained project (playwright.config.ts) and the tests inside it
// build on one another.
test.describe.configure({ mode: 'serial' });

const usd = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

const ITEM = 'Index fund';
const GOAL = 'Emergency fund';
const SAVED = 250;
const target = addMonths(MONTH_CURRENT, 1);

let itemId = 0;

async function resetState(): Promise<void> {
  const uid = await getTestUserId(env.E2E_USER_EMAIL);
  // Month created by the rollover test, and the goal link goes with the rows.
  const steps = [
    await admin.from('line_items').delete().eq('user_id', uid).eq('period_month', target),
    await admin.from('income').delete().eq('user_id', uid).eq('period_month', target),
    await admin.from('line_items').delete().eq('user_id', uid).eq('name', ITEM),
    await admin.from('goals').delete().eq('user_id', uid),
    await admin.from('categories').update({ bucket: null }).eq('user_id', uid),
    await admin.from('budget_rule_settings').delete().eq('user_id', uid),
    await admin.from('user_preferences').update({ rule_start_month: null }).eq('user_id', uid),
  ];
  // A silently failed reset leaks state into the chained rollover/delete-month projects.
  for (const { error } of steps) if (error) throw new Error(`resetState: ${error.message}`);
}

test.describe('savings goals @regression', () => {
  test.beforeAll(async () => {
    await reseedTestUser();
    const uid = await getTestUserId(env.E2E_USER_EMAIL);
    // The seed has no savings expense; goals link to one.
    const { data: cat, error: catErr } = await admin
      .from('categories').select('id').eq('user_id', uid).eq('name', 'Savings or Investments').single();
    if (catErr) throw catErr;
    const { data: item, error } = await admin
      .from('line_items')
      .insert({
        user_id: uid, category_id: cat.id, name: ITEM,
        projected: 300, actual: 0, period_month: MONTH_CURRENT,
      })
      .select('id').single();
    if (error) throw error;
    itemId = item.id as number;
  });
  test.afterAll(async () => {
    await resetState();
  });

  test('adds a goal from the Emergency fund suggestion', async ({
    dashboardPage, settingsPage,
  }) => {
    await dashboardPage.goto();
    // Assigning the Savings group is what starts the rule history.
    await dashboardPage.header.openSettings();
    await expect(settingsPage.heading).toBeVisible();
    await settingsPage.assignGroup('Savings or Investments', 'Savings');
    await settingsPage.backButton.click();

    const nav = dashboardPage.page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('button', { name: /Goals/ }).click();
    const goals = new GoalsPage(dashboardPage.page);
    await expect(goals.heading).toBeVisible();

    const income = INCOME[MONTH_CURRENT].actual;
    await expect(goals.suggestion(GOAL)).toContainText(`6× income (${usd(income * 6)})`);
    await goals.suggestion(GOAL).click();

    await expect(goals.progressBar(GOAL)).toBeVisible();
    await expect(goals.deleteButton(GOAL)).toBeVisible();
    await expect(dashboardPage.page.getByText(`${usd(0)} of ${usd(income * 6)}`)).toBeVisible();
    // The suggestion is used up once the goal exists.
    await expect(goals.suggestion(GOAL)).toHaveCount(0);
  });

  test('linking a Savings expense and entering an actual moves the goal forward', async ({
    dashboardPage,
  }) => {
    await dashboardPage.goto();
    const picker = dashboardPage.page.getByLabel(`Goal for ${ITEM}`);
    await expect(picker).toBeVisible();
    await expect(picker).toHaveValue('');

    const saved = dashboardPage.page.waitForResponse(
      (r) => r.url().includes('/rest/v1/line_items') && r.request().method() === 'PATCH',
    );
    await picker.selectOption({ label: `🎯 ${GOAL}` });
    await saved;

    await dashboardPage.lineItem(itemId).setActual(SAVED);

    const nav = dashboardPage.page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('button', { name: /Goals/ }).click();
    const goals = new GoalsPage(dashboardPage.page);
    await expect(goals.heading).toBeVisible();

    const income = INCOME[MONTH_CURRENT].actual;
    await expect(dashboardPage.page.getByText(`${usd(SAVED)} of ${usd(income * 6)}`)).toBeVisible();
    await expect(goals.progressBar(GOAL)).toHaveAttribute(
      'aria-valuenow', String(Math.round((SAVED / (income * 6)) * 100)),
    );
    await expect(goals.summary).toContainText('Invested since');
    await expect(goals.summary).toContainText(usd(SAVED));
  });

  test('the Goals page has no serious or critical a11y violations on desktop', async ({
    dashboardPage,
  }) => {
    await dashboardPage.goto();
    await dashboardPage.page.getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: /Goals/ }).click();
    const goals = new GoalsPage(dashboardPage.page);
    await expect(goals.progressBar(GOAL)).toBeVisible();

    const results = await new AxeBuilder({ page: dashboardPage.page })
      .withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
  });

  test('the Goals page has no serious or critical a11y violations at 375px', async ({
    dashboardPage,
  }) => {
    await dashboardPage.page.setViewportSize({ width: 375, height: 812 });
    await dashboardPage.goto();
    await dashboardPage.page.getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: /Goals/ }).click();
    const goals = new GoalsPage(dashboardPage.page);
    await expect(goals.progressBar(GOAL)).toBeVisible();

    const results = await new AxeBuilder({ page: dashboardPage.page })
      .withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
  });

  test('rolling the month over keeps the goal link', async ({ dashboardPage }) => {
    const uid = await getTestUserId(env.E2E_USER_EMAIL);
    const { data: goal } = await admin
      .from('goals').select('id').eq('user_id', uid).eq('name', GOAL).single();

    await dashboardPage.goto();
    dashboardPage.page.once('dialog', (d) => d.accept());
    await dashboardPage.header.startNextMonth.click();
    await expect(dashboardPage.header.monthLabel).toHaveText(monthLabel(target));

    await expect(dashboardPage.page.getByLabel(`Goal for ${ITEM}`)).toHaveValue(String(goal?.id));
    // Asserted at the database too: the picker could show a stale local value.
    const { data: copied } = await admin
      .from('line_items').select('goal_id').eq('user_id', uid)
      .eq('period_month', target).eq('name', ITEM).single();
    expect(copied?.goal_id).toBe(goal?.id);
  });

  test('deleting the goal leaves the expense on "No goal"', async ({ dashboardPage }) => {
    await dashboardPage.goto();
    await dashboardPage.page.getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: /Goals/ }).click();
    const goals = new GoalsPage(dashboardPage.page);
    await expect(goals.progressBar(GOAL)).toBeVisible();

    dashboardPage.page.once('dialog', (d) => d.accept());
    await goals.deleteButton(GOAL).click();
    await expect(goals.progressBar(GOAL)).toHaveCount(0);

    await dashboardPage.page.getByRole('button', { name: /Back to budget/ }).click();
    const picker = dashboardPage.page.getByLabel(`Goal for ${ITEM}`);
    await expect(picker).toBeVisible();
    await expect(picker).toHaveValue('');
    await expect(picker.locator('option:checked')).toHaveText('No goal');
  });
});

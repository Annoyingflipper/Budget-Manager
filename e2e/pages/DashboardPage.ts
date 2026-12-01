import type { Page, Locator } from '@playwright/test';
import { HeaderComponent } from '../components/HeaderComponent';
import { ToastComponent } from '../components/ToastComponent';
import { CategoryTableComponent } from '../components/CategoryTableComponent';
import { LineItemRowComponent } from '../components/LineItemRowComponent';

export class DashboardPage {
  readonly header: HeaderComponent;
  readonly toast: ToastComponent;
  constructor(public readonly page: Page) {
    this.header = new HeaderComponent(page);
    this.toast = new ToastComponent(page);
  }
  get projectedBalance(): Locator { return this.page.getByTestId('projected-balance'); }
  get actualBalance(): Locator { return this.page.getByTestId('actual-balance'); }
  get stillToPay(): Locator { return this.page.getByTestId('still-to-pay'); }
  get comingUp(): Locator { return this.page.getByTestId('coming-up'); }
  get overdueBucket(): Locator { return this.page.getByTestId('bucket-overdue'); }
  get dueSoonBucket(): Locator { return this.page.getByTestId('bucket-dueSoon'); }
  get cashflowVerdict(): Locator { return this.page.getByTestId('cashflow-verdict'); }

  get ruleInvite(): Locator { return this.page.getByTestId('budget-rule-invite'); }
  get rulePanel(): Locator { return this.page.getByTestId('budget-rule-panel'); }
  ruleRow(bucket: 'needs' | 'wants' | 'savings'): Locator {
    return this.page.getByTestId(`rule-row-${bucket}`);
  }

  async goto(): Promise<void> {
    await this.page.goto('/');
    // Dismiss the changelog modal if it appears (auto-shows on first visit after a
    // version bump; it intercepts pointer events until closed).
    const gotIt = this.page.getByRole('button', { name: 'Got it' });
    try {
      await gotIt.click({ timeout: 3000 });
    } catch {
      // Modal was not present — that's fine.
    }
  }
  categoryTable(categoryId: number): CategoryTableComponent {
    return new CategoryTableComponent(this.page, categoryId);
  }
  lineItem(itemId: number): LineItemRowComponent {
    return new LineItemRowComponent(this.page, itemId);
  }
}

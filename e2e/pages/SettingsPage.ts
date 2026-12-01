import type { Page, Locator } from '@playwright/test';
import { ThemeSwitcherComponent } from '../components/ThemeSwitcherComponent';
import { CategoryRowComponent } from '../components/CategoryRowComponent';

export class SettingsPage {
  readonly theme: ThemeSwitcherComponent;
  constructor(public readonly page: Page) {
    this.theme = new ThemeSwitcherComponent(page);
  }
  get heading(): Locator { return this.page.getByRole('heading', { name: 'Appearance' }); }
  get backButton(): Locator { return this.page.getByRole('button', { name: /Back to budget/ }); }
  get addCategoryButton(): Locator { return this.page.getByRole('button', { name: '+ Add category' }); }
  get newCategoryInput(): Locator { return this.page.getByPlaceholder('New category name'); }
  get whatsNewButton(): Locator { return this.page.getByRole('button', { name: /What's new/ }); }

  categoryRow(name: string): CategoryRowComponent {
    return new CategoryRowComponent(this.page, name);
  }
  async addCategory(name: string): Promise<void> {
    await this.addCategoryButton.click();
    await this.newCategoryInput.fill(name);
    await this.newCategoryInput.press('Enter');
  }
  deleteDialog(categoryName: string): Locator {
    return this.page.getByRole('dialog', { name: `Delete ${categoryName}` });
  }

  groupSelect(categoryName: string): Locator {
    return this.page.getByLabel(`Group for ${categoryName}`);
  }
  /** Pick a bucket and wait for the categories PATCH to commit. */
  async assignGroup(categoryName: string, label: 'Needs' | 'Wants' | 'Savings'): Promise<void> {
    const saved = this.page.waitForResponse(
      (r) => r.url().includes('/rest/v1/categories') && r.request().method() === 'PATCH',
    );
    await this.groupSelect(categoryName).selectOption({ label });
    await saved;
  }
  async saveSplit(needs: number, wants: number, savings: number): Promise<void> {
    await this.page.getByLabel('Needs %').fill(String(needs));
    await this.page.getByLabel('Wants %').fill(String(wants));
    await this.page.getByLabel('Savings %').fill(String(savings));
    await this.page.getByRole('button', { name: 'Save', exact: true }).click();
  }
}

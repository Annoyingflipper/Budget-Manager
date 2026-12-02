import type { Page, Locator } from '@playwright/test';

export class GoalsPage {
  constructor(public readonly page: Page) {}

  get heading(): Locator { return this.page.getByRole('heading', { name: 'Goals', level: 1 }); }
  get summary(): Locator { return this.page.getByRole('region', { name: 'Summary' }); }
  get streak(): Locator { return this.page.getByTestId('streak'); }
  suggestion(name: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${name} —`) });
  }
  /** The goal card is a div; the progressbar carries the goal's name. */
  progressBar(name: string): Locator {
    return this.page.getByRole('progressbar', { name: `${name} progress` });
  }
  card(name: string): Locator {
    return this.page.getByRole('region', { name: 'Goals' }).locator('div', {
      has: this.page.getByRole('button', { name: `Delete ${name}` }),
    }).last();
  }
  deleteButton(name: string): Locator {
    return this.page.getByRole('button', { name: `Delete ${name}` });
  }
}

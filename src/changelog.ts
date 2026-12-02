export type ChangelogEntry = {
  version: string;
  date: string;
  title: string;
  highlights: string[];
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.3',
    date: '2026-12-02',
    title: 'Your 50/30/20',
    highlights: [
      'Give each category a group (Needs, Wants or Savings) in Settings.',
      'The dashboard tells you when Needs or Wants go over, or Savings falls short.',
      'Link a savings expense to a goal; the new 🎯 Goals page shows progress, your streak and history.',
      'Change your split any time. Past months keep the one they had.',
    ],
  },
  {
    version: '2.2',
    date: '2026-09-20',
    title: 'A proper look',
    highlights: [
      'New layout: the navigation lives in a sidebar on a computer and a bar along the bottom on a phone, so it is always there instead of only at the top of the page.',
      'The month controls moved into their own row above the budget — they act on the month you are looking at, not on which page you are on.',
      'Everything is now set on one type scale, so headings look like headings and amounts line up down a column instead of drifting.',
      'Text colours were corrected across all six themes. Several of them, error messages especially, were genuinely hard to read before.',
      'Tabbing through the app now shows you where you are, and every box you can type into tells a screen reader what it is for.',
      'On a phone, sign out is in Settings.',
    ],
  },
  {
    version: '2.1',
    date: '2026-09-20',
    title: 'Mesada',
    highlights: [
      'The app has a name and a face: Mesada, with a new coin-stack icon.',
      'You can install it. In Chrome, look for the install button in the address bar — it opens in its own window with its own Dock icon, no browser tabs.',
      "The window's title bar now picks up whichever theme you are using.",
      'Small speed boost: the Insights, Accounts and Settings pages now load only when you open them, so first paint is a touch faster if you go straight to your dashboard.',
    ],
  },
  {
    version: '2.0',
    date: '2026-08-24',
    title: 'Due dates',
    highlights: [
      'Every expense can now carry a due date, right next to where you mark it paid.',
      'A new "Coming up" panel splits what you still owe into overdue, due within the week, and later.',
      'Overdue bills are flagged on the row itself, so you can spot them while you scroll.',
      'It compares what is due soon against what your accounts hold, and tells you plainly whether you are covered.',
      'Starting a new month now carries each bill\'s due day across, adjusted for short months.',
      'Fixed: rolling a month over used to reset foreign expenses to your base currency. They now keep their own currency and rate.',
    ],
  },
  {
    version: '1.9',
    date: '2026-08-02',
    title: 'Accounts & currencies',
    highlights: [
      'New 🏦 Accounts page — track what you hold across US dollars, euros and bolívares.',
      'Balances are yours to keep up to date, and can go negative for a credit card.',
      'See a subtotal per currency plus one "total available" converted into the currency you pick.',
      'Any expense can now be recorded in its own currency — log 30,000 Bs as 30,000 Bs.',
      "A foreign expense converts at the rate from the day you paid it, not today's.",
      'Changed money at a different rate than the official one? Type your own rate on that expense.',
      'Exchange rates update themselves: the ECB reference rate for euros, the official BCV rate for bolívares.',
      'Rates are stored per day, so figures use the rate that applied at the time — and you can enter or correct any past date yourself.',
      'CSV export now includes each expense’s currency and its converted amounts.',
      'Attach receipts and payment screenshots to any expense — several per expense, images or PDFs.',
      'Tap a receipt to view it full-screen, with arrow keys to move between them.',
      'Photos are shrunk in your browser before uploading, so they stay quick and take little space.',
    ],
  },
  {
    version: '1.8',
    date: '2026-06-13',
    title: 'Paid dates',
    highlights: [
      'Hit "Mark paid" on any line item to stamp today\'s date — it\'s editable and clearable if you change your mind.',
      'Paid vs. unpaid is visible at a glance on every row.',
      'New "Still to pay" summary shows how many bills and how much remain unpaid this month.',
    ],
  },
  {
    version: '1.7',
    date: '2026-06-11',
    title: 'Budget health & cleanup',
    highlights: [
      'Each category now shows a budget bar — green under budget, amber near the limit, red when over.',
      'Made a month by accident? Delete any future month from the header (🗑 Delete this month).',
      'Current and past months are protected — only months after this one can be deleted.',
    ],
  },
  {
    version: '1.6',
    date: '2026-06-01',
    title: 'Insights',
    highlights: [
      'New 📊 Insights page (next to Settings) with a projected-vs-actual chart.',
      'Over-budget categories show in red, on/under budget in green.',
      'Automatic "vs last month" comparison of what you actually spent.',
      'Export your budget to CSV — this month or all history.',
    ],
  },
  {
    version: '1.5.1',
    date: '2026-05-30',
    title: 'Polish & changelog',
    highlights: [
      'Mobile drag-and-drop now works for reordering categories.',
      'Renaming, adding, deleting, and reordering categories no longer needs a page refresh.',
      'Delete confirmation is now one-at-a-time across line items.',
      "New \"What's new\" button in Settings; this popup auto-shows after each release.",
      'Anonymous performance + traffic metrics via Vercel Analytics.',
      'Updated logo emoji.',
    ],
  },
  {
    version: '1.5',
    date: '2026-05-30',
    title: 'Custom categories',
    highlights: [
      'Categories are now yours to edit from Settings → Categories.',
      'Rename, add, delete (with forced move of items), reorder via drag handle.',
      'Pick the emoji for each category from a curated grid or paste any emoji.',
    ],
  },
  {
    version: '1.4',
    date: '2026-05-30',
    title: 'Month rollover & history',
    highlights: [
      'Each calendar month is now its own budget snapshot.',
      'Use ← / → in the header to navigate; past months stay editable.',
      'New "Start <next month>" button copies projected values forward.',
    ],
  },
  {
    version: '1.3',
    date: '2026-05-27',
    title: 'Auth polish',
    highlights: [
      'Authenticator-app labels now read by Vercel URL instead of "localhost:3000".',
      'Documented session persistence and deferred items.',
    ],
  },
];

export const LATEST_VERSION = CHANGELOG[0].version;

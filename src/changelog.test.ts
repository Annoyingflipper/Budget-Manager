import { describe, it, expect } from 'vitest';
import { CHANGELOG, LATEST_VERSION } from './changelog';

// v2.2 nearly shipped with LATEST_VERSION still at '2.1' because nothing
// asserted that the version being released has a changelog entry. Bump the
// literal below together with the entry, in the same commit.
const SHIPPING_VERSION = '2.3';

describe('changelog', () => {
  it('LATEST_VERSION is the newest entry', () => {
    expect(LATEST_VERSION).toBe(CHANGELOG[0].version);
  });

  it('the newest entry is the version being shipped', () => {
    expect(CHANGELOG[0].version).toBe(SHIPPING_VERSION);
  });

  it('the newest entry has a title and at least one highlight', () => {
    expect(CHANGELOG[0].title.length).toBeGreaterThan(0);
    expect(CHANGELOG[0].highlights.length).toBeGreaterThan(0);
  });
});

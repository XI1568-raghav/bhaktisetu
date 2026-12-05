import { describe, expect, it } from 'vitest';
import { activeCategoryKey } from '../components/CategoryNav';

// Website review (Dec 2026): the top menu now shows which section the devotee is in.
describe('activeCategoryKey', () => {
  it('lights the category that links to the current page', () => {
    expect(activeCategoryKey('/pujas')).toBe('worship');
    expect(activeCategoryKey('/temples/kaal-bhairav')).toBe('worship');
  });
  it('lights nothing on the home page or an unknown page', () => {
    expect(activeCategoryKey('/')).toBeNull();
    expect(activeCategoryKey(null)).toBeNull();
    expect(activeCategoryKey('/no-such-page')).toBeNull();
  });
});

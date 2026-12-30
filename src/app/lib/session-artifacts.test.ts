import { afterEach, expect, it, vi } from 'vitest';
import { clearBrowserSessionArtifacts } from './session-artifacts';

afterEach(() => vi.unstubAllGlobals());
const state = () => ({
  multi_qs_draft_user_sample: 'a', qs_draft_user_sample: 'b', panelist_profile_draft_user: 'c',
  panelist_kit_token_sample: 'd', concept_lab_draft_id: 'e', theme: 'light',
  removeItem(key: string) { Reflect.deleteProperty(this, key); },
});

it('clears every private draft and kit prefix in both stores on account change', () => {
  const stores = { sessionStorage: state(), localStorage: state() };
  vi.stubGlobal('window', stores);
  clearBrowserSessionArtifacts();
  for (const storage of Object.values(stores)) expect(Object.keys(storage)).toEqual(['theme', 'removeItem']);
});

it('continues clearing legacy data when session storage is blocked', () => {
  const localStorage = state();
  vi.stubGlobal('window', { get sessionStorage() { throw Error('blocked'); }, localStorage });
  clearBrowserSessionArtifacts();
  expect(Object.keys(localStorage)).toEqual(['theme', 'removeItem']);
});

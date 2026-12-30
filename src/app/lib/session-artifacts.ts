import { PANELIST_PROFILE_DRAFT_STORAGE_PREFIX } from './panelist-profile-draft';

const privatePrefixes = [
  'qs_draft_', 'multi_qs_draft_', 'panelist_kit_', PANELIST_PROFILE_DRAFT_STORAGE_PREFIX, 'concept_lab_draft_',
];

export function clearBrowserSessionArtifacts() {
  if (typeof window === 'undefined') return;
  for (const area of ['sessionStorage', 'localStorage'] as const) {
    try {
      const storage = window[area];
      for (const key of Object.keys(storage)) {
        if (privatePrefixes.some(prefix => key.startsWith(prefix))) storage.removeItem(key);
      }
    } catch {
      // A browser storage policy must not stop sign-out or cleanup in the other store.
    }
  }
}

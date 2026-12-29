import { markPanelistKitSubmitted } from './db/panelist-kits';
import { queryKeys } from './hooks';
import { queryClient } from './query-client';
import { discardDraft } from './tasting-workflow';

// Called only after the response insert succeeds. A box update failure must
// never prompt the panelist to submit the same answers again.
export async function finishTasting(userId: string, productId: string, multiSample: boolean) {
  const tokenKey = 'panelist_kit_token_' + productId;
  const codeKey = 'panelist_kit_manual_code_' + productId;
  let warning = '';
  try {
    const token = sessionStorage.getItem(tokenKey);
    const manualCode = sessionStorage.getItem(codeKey);
    if (token || manualCode) {
      await markPanelistKitSubmitted({ token, manualCode });
      sessionStorage.removeItem(tokenKey);
      sessionStorage.removeItem(codeKey);
    }
  } catch {
    warning = 'Answers saved. If you used a tasting box, keep the insert and contact the study team to confirm its status.';
  }
  discardDraft((multiSample ? 'multi_' : '') + 'qs_draft_' + userId + '_' + productId);
  void queryClient.invalidateQueries({ queryKey: queryKeys.userResponses(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.allResponses });
  return warning;
}

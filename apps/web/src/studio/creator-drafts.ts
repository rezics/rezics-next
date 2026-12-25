import { isStudioDraft, type OwnDraftPageData } from '../threads/own-drafts/model';

/** Native list metadata only. Explicit resume still rechecks the current opening and its exact revision. */
export function resumableDrafts(page: OwnDraftPageData) {
  return page.drafts
    .filter((draft) => isStudioDraft(draft, page.viewer.accountId) && Number.isFinite(Date.parse(draft.savedAt)))
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

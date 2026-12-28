import { isStudioDraft, type OwnDraftPageData } from './model';

/** Keep native order and leave the page untouched when Studio sorts the eligible openings. */
export function datedStudioOpenings(page: OwnDraftPageData) {
  return page.drafts.filter(
    (draft) => isStudioDraft(draft, page.viewer.accountId) && Number.isFinite(Date.parse(draft.savedAt)),
  );
}

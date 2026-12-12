import type { OwnDraftPageData } from '../threads';

/** Native list metadata only. Explicit resume still rechecks the current opening and its exact revision. */
export function resumableDrafts(page: OwnDraftPageData) {
  return page.drafts
    .filter(
      (draft) =>
        draft.authorId === page.viewer.accountId &&
        draft.kind === 'discussion' &&
        draft.documentKind === 'opening' &&
        draft.actions.resume &&
        Number.isFinite(Date.parse(draft.savedAt)),
    )
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

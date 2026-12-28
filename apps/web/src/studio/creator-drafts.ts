import type { OwnDraftPageData } from '../threads';
import { datedStudioOpenings } from '../threads/own-drafts/studio-openings';

/** Native list metadata only. Explicit resume still rechecks the current opening and its exact revision. */
export function resumableDrafts(page: OwnDraftPageData) {
  return datedStudioOpenings(page).sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

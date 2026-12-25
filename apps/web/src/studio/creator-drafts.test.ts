import { expect, test } from 'bun:test';
import type { OwnDraftEntry, OwnDraftPageData } from '../threads';
import { resumableDrafts } from './creator-drafts';

const viewer = { accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000001', authnEpoch: 7 };
function draft(n: number, overrides: Partial<OwnDraftEntry> = {}): OwnDraftEntry {
  const id = `0192f3a0-6c1e-7b2a-9d4e-00000000000${n}`;
  const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
  return {
    id,
    threadId,
    firstPostId: id,
    revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000013',
    authorId: viewer.accountId,
    kind: 'discussion',
    documentKind: 'opening',
    title: 'The north pier',
    savedAt: `2026-10-0${n}T12:00:00Z`,
    licence: 'LicenseRef-rezics-terms',
    language: 'en',
    board: { id: '0192f3a0-6c1e-7b2a-9d4e-000000000014', title: 'Travel notes', realmId: null },
    subjectIds: [],
    mediaIds: [],
    actions: {
      resume: `/v1/accounts/${viewer.accountId}/drafts/${id}?threadId=${threadId}`,
      edit: null,
      erase: null,
      publish: null,
    },
    ...overrides,
  };
}

test('resume chooses the latest eligible account opening without reordering the native draft page', () => {
  const older = draft(2);
  const newer = draft(3);
  const page: OwnDraftPageData = {
    viewer,
    state: 'preparing',
    next: 'opaque-next',
    drafts: [
      older,
      draft(4, { documentKind: 'reply' }),
      newer,
      draft(5, { authorId: 'other' }),
      draft(6, { savedAt: 'unknown' }),
      draft(7, { firstPostId: older.id }),
      draft(8, { actions: older.actions }),
    ],
  };
  expect(resumableDrafts(page)).toEqual([newer, older]);
  expect(page.drafts[0]).toBe(older);
  expect(page.next).toBe('opaque-next');
});

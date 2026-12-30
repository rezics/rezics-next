import { documentVersion, type DocumentSnapshot } from '@rezics/document/snapshot';
import { expect, test } from 'bun:test';
import { introductionDraft, reviewIntroduction } from '../src/library/collections/editor/collection-introduction-draft';

const hidden = { description: null, about: null, aboutUnavailable: true } as const;
const about = {
  postId: '01913b56-8282-79e6-a325-123456789abc',
  revisionId: '01913b56-8282-79e6-a325-123456789abd',
  language: 'en',
};
const description: DocumentSnapshot = {
  version: documentVersion,
  profile: 'text',
  doc: {
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { id: 'intro' }, content: [{ type: 'text', text: 'Read in order.' }] }],
  },
};

test('a Description edit preserves a withheld About selection, including after a newer revision is disclosed', () => {
  const draft = introductionDraft(hidden);
  expect(reviewIntroduction(hidden, draft).dirty).toBe(false);
  const edit = reviewIntroduction(hidden, { ...draft, description });
  expect(edit.patch).toEqual({ description });
  const basis = { description: null, about };
  const rebased = reviewIntroduction(basis, introductionDraft(basis, edit.patch));
  expect(rebased.patch).toEqual({ description });
  expect(rebased.value).toEqual({ description, about });
});

test('clearing a withheld post is explicit and a replacement carries the exact revision and canonical language', () => {
  const draft = introductionDraft(hidden);
  const clear = reviewIntroduction(hidden, { ...draft, removeUnavailable: true });
  expect(clear.patch).toEqual({ about: null });
  expect(clear.value?.aboutUnavailable).toBeUndefined();
  const link = `/posts/${about.postId}/revisions/${about.revisionId}`;
  expect(reviewIntroduction(hidden, { ...draft, link }).invalidLanguage).toBe(true);
  const change = reviewIntroduction(hidden, { ...draft, link, language: 'EN' });
  expect(change.patch).toEqual({ about });
  expect(change.value?.aboutUnavailable).toBeUndefined();
});

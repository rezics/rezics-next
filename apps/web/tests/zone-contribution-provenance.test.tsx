import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ContributionProvenance,
  type RealmExplanationOwnerView,
} from '../src/features/zones/contribution-preview/provenance';
import { threadCreationPreset } from '../src/threads/thread-creation-lifetime';

const zoneId = '01940000-0000-7000-8000-000000000010';
const realmId = '01940000-0000-7000-8000-000000000020';
const subjectId = '01940000-0000-7000-8000-000000000030';
const boardId = '01940000-0000-7000-8000-000000000040';
const postId = '01940000-0000-7000-8000-000000000050';
const revisionId = '01940000-0000-7000-8000-000000000060';
const returnTo = `/en/zones/${zoneId}/guide/meeting`;
const note = { realmId, boardId, subjectId, postId, revisionId, text: 'Read the final chapter next week.' };
const owner: RealmExplanationOwnerView = {
  realmId,
  subjectId,
  manage: 'admitted',
  board: { id: boardId, purpose: 'discussion', visibility: 'protected' },
  discussion: {
    state: 'ready',
    context: { subjectId, subjectLabel: null, place: { kind: 'realm', id: realmId, title: 'Reading club' } },
    request: {
      kind: 'subjectThreads',
      id: subjectId,
      place: realmId,
      board: boardId,
      threadKind: 'discussion',
      limit: 5,
    },
    entry: { state: 'current', action: 'allowed', board: { id: boardId, title: 'Member discussion' } },
  },
  note,
};

function preview(title: string, view?: RealmExplanationOwnerView) {
  return renderToStaticMarkup(
    <ContributionProvenance
      locale="en"
      correction={{ subjectId, title, source: 'Publisher catalogue' }}
      returnTo={returnTo}
      {...(view ? { owner: view } : {})}
    />,
  );
}

test('a public title correction keeps the exact Realm revision and admits only the native composer operands', () => {
  const original = preview('Lantern Atlas', owner);
  const corrected = preview('The Lantern Atlas', owner);
  expect(original).toContain('>Lantern Atlas</a>');
  expect(corrected).toContain('>The Lantern Atlas</a>');
  for (const html of [original, corrected]) {
    expect(html).toContain(`via=${encodeURIComponent(returnTo)}`);
    expect(html).toContain(note.text);
    expect(html).toContain(`href="/en/posts/${postId}/revisions/${revisionId}"`);
  }
  const composer = corrected.match(new RegExp(`href="(/en/boards/${boardId}/new\\?[^"]+)"`))?.[1];
  expect(typeof composer).toBe('string');
  const url = new URL(composer!.replaceAll('&amp;', '&'), 'https://rezics.invalid');
  expect(threadCreationPreset(Object.fromEntries(url.searchParams))).toEqual({
    subject: subjectId,
    subjectTitle: 'The Lantern Atlas',
  });
});

test('a visitor or another Board cannot receive the private note or revision', () => {
  for (const view of [
    undefined,
    { ...owner, manage: 'denied' as const },
    { ...owner, board: { ...owner.board, id: postId } },
    { ...owner, note: { ...note, boardId: postId } },
  ]) {
    const html = preview('The Lantern Atlas', view);
    expect(html).toContain('>The Lantern Atlas</a>');
    expect(html).not.toContain(note.text);
    expect(html).not.toContain(revisionId);
  }
});

test('an independently disclosed note does not grant creation on the protected Board', () => {
  const html = preview('The Lantern Atlas', {
    ...owner,
    discussion: {
      ...owner.discussion,
      entry: { state: 'current', action: 'denied', board: { id: boardId, title: 'Member discussion' } },
    },
  });
  expect(html).toContain(note.text);
  expect(html).toContain(revisionId);
  expect(html).not.toContain(`/en/boards/${boardId}/new`);
});

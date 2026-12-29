import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ContributionProvenance,
  type RealmExplanationOwnerView,
} from '../src/features/zones/contribution-preview/provenance';

const zoneId = '01940000-0000-7000-8000-000000000010';
const realmId = '01940000-0000-7000-8000-000000000020';
const subjectId = '01940000-0000-7000-8000-000000000030';
const otherRealmId = '01940000-0000-7000-8000-000000000040';
const postId = '01940000-0000-7000-8000-000000000050';
const revisionId = '01940000-0000-7000-8000-000000000060';
const returnTo = `/en/zones/${zoneId}/guide/meeting`;
const composerHref = `/en/subjects/${subjectId}/publish/${realmId}/discussion`;
const note = { realmId, subjectId, postId, revisionId, text: 'Read the final chapter next week.' };
const place = { kind: 'realm', id: realmId, title: 'Reading club', visibility: 'protected' } as const;
const policy = { title: 'Member discussion', revision: '1' };
const owner: RealmExplanationOwnerView = {
  realmId,
  subjectId,
  manage: 'admitted',
  visibility: 'protected',
  discussion: {
    state: 'ready',
    context: {
      subjectId,
      subjectLabel: null,
      place,
    },
    request: {
      kind: 'subjectThreads',
      id: subjectId,
      place: realmId,
      threadKind: 'discussion',
      limit: 5,
    },
    entry: { state: 'current', action: 'allowed', policy },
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
  expect(corrected).toContain(`href="${composerHref}"`);
});

test('a private explanation requires a current protected discussion in the same Realm', () => {
  const { discussion } = owner;
  for (const view of [
    undefined,
    { ...owner, manage: 'denied' as const },
    { ...owner, visibility: 'public' as const },
    { ...owner, realmId: otherRealmId },
    {
      ...owner,
      discussion: {
        ...discussion,
        context: { ...discussion.context, place: { ...place, visibility: 'public' as const } },
      },
    },
  ]) {
    const html = preview('The Lantern Atlas', view);
    expect(html).toContain('>The Lantern Atlas</a>');
    expect(html).not.toContain(note.text);
    expect(html).not.toContain(revisionId);
    expect(html).not.toContain(composerHref);
  }
  const unrelated = preview('The Lantern Atlas', { ...owner, note: { ...note, realmId: otherRealmId } });
  expect(unrelated).not.toContain(note.text);
  expect(unrelated).not.toContain(revisionId);
  expect(unrelated).toContain(`href="${composerHref}"`);
});

test('an independently disclosed note does not grant creation in the protected Realm', () => {
  const html = preview('The Lantern Atlas', {
    ...owner,
    discussion: {
      ...owner.discussion,
      entry: { state: 'current', action: 'denied', policy },
    },
  });
  expect(html).toContain(note.text);
  expect(html).toContain(revisionId);
  expect(html).not.toContain(composerHref);
});

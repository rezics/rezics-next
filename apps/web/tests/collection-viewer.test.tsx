import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { expect, mock, test } from 'bun:test';
import * as start from '../.storybook/react-start';
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
import { createKernelClient } from '@rezics/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CollectionViewerFacts, CollectionMember } from '../src/library/reads';
const {
  collectionMemberReturnAddress,
  collectionViewerActionHref,
  collectionViewerFactForMember,
  collectionViewerProjection,
  collectionViewerVoteCurrent,
} = await import('../src/library/collections/reader/collection-viewer/model');
const { subjectVisitReturn } = await import('../src/features/pages/subject-visit-navigation');
import type { SessionEnv } from '../src/session/client';

mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://rezics.test' } }));
const { loadEditableCollectionPage } = await import('../src/library/collections/reader/collection-load');
const { CollectionReadMembers } = await import('../src/library/collections/reader/collection-reading');
const { CollectionMemberViewerDetails } = await import('../src/library/collections/reader/collection-member-row');

const collectionId = '00000000-0000-4000-8000-000000000101';
const subjectId = '00000000-0000-4000-8000-000000000111';
const memberIds = ['00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000202'];
const questionId = '00000000-0000-7000-8000-000000000001';
const stamp = '2026-10-31T00:00:00.000Z';
const members = memberIds.map((id, index) => ({
  id,
  target: { family: 'subject', id: subjectId },
  subjectId,
  note: index === 0 ? 'First curator note.' : 'Second curator note.',
  addedAt: stamp,
  subject: { id: subjectId, type: 'schema:Book', types: ['schema:Book'], label: 'Repeated work', cover: null },
}));
const facts: CollectionViewerFacts = {
  state: 'current',
  question: {
    id: questionId,
    revision: 1,
    grain: 'item',
    scale: { min: 0, max: 20, displayStep: 1 },
    meaning: 'Your personal rating',
  },
  rows: [
    {
      rowKey: memberIds[0]!,
      subjectId,
      entry: {
        state: 'present',
        incarnationId: '00000000-0000-4000-8000-000000000301',
        audience: 'private' as const,
        entryState: 'in_progress',
        revision: 7,
      },
      vote: { state: 'present', questionId, questionRevision: 1, audience: 'private' as const, units: 14, revision: 9 },
    },
    {
      rowKey: memberIds[1]!,
      subjectId,
      entry: { state: 'absent' },
      vote: { state: 'absent', questionId, questionRevision: 1 },
    },
  ],
};

test('current private facts match duplicate occurrences by exact row key and original subject identity', () => {
  const projection = collectionViewerProjection(facts, { mode: 'session', viewerId: 'reader' }, 'reader', true);
  expect(projection.state).toBe('current');
  expect(collectionViewerFactForMember(projection, members[0] as CollectionMember)).toMatchObject({
    rowKey: memberIds[0],
    entry: { state: 'present', revision: 7 },
  });
  expect(collectionViewerFactForMember(projection, members[1] as CollectionMember)).toMatchObject({
    rowKey: memberIds[1],
    entry: { state: 'absent' },
  });
  expect(
    collectionViewerFactForMember(projection, { ...members[0]!, id: '00000000-0000-4000-8000-000000000299' }),
  ).toBe(undefined);
  expect(collectionViewerVoteCurrent(facts.rows[0]!, facts.question)).toBe(true);
  expect(
    collectionViewerVoteCurrent(facts.rows[0]!, { ...facts.question!, revision: facts.question!.revision + 1 }),
  ).toBe(false);
  expect(
    collectionViewerVoteCurrent(facts.rows[0]!, { ...facts.question!, scale: { min: 0, max: 10, displayStep: 1 } }),
  ).toBe(false);
});

test('anonymous, replaced and unavailable readers never turn projection omission into personal absence', () => {
  expect(collectionViewerProjection(facts, { mode: 'anonymous', viewerId: null }, null, true)).toEqual({
    state: 'withheld',
  });
  expect(collectionViewerProjection(facts, { mode: 'session', viewerId: 'old-reader' }, 'new-reader', true)).toEqual({
    state: 'withheld',
  });
  expect(collectionViewerProjection(facts, { mode: 'session', viewerId: 'reader' }, 'reader', false)).toEqual({
    state: 'withheld',
  });
  expect(collectionViewerProjection(undefined, { mode: 'session', viewerId: 'reader' }, 'reader', true)).toEqual({
    state: 'unavailable',
  });
  for (const state of ['withheld', 'unavailable'] as const) expect(renderViewer({ state })).toBe('');
  const noQuestion = renderViewer({ ...facts, question: null });
  expect(noQuestion).toContain('Currently reading');
  expect(noQuestion).not.toContain('Your rating');
  expect(renderViewer(facts, 1)).toBe('');
});

function renderViewer(projection: Parameters<typeof CollectionMemberViewerDetails>[0]['projection'], index = 0) {
  return renderToStaticMarkup(
    createElement(CollectionMemberViewerDetails, {
      member: members[index] as CollectionMember,
      projection,
      liked: true,
    }),
  );
}

test('Liked shows a current zero score without inferring write access and withdraws it on a reader change', () => {
  const row = facts.rows[0]!;
  if (row.vote.state !== 'present') throw new Error('Expected a rated occurrence');
  const candidate = {
    ...row,
    vote: { ...row.vote, units: 0 },
    actions: { state: 'current', allowed: [{ action: 'library_entry:update', operations: ['library_entry.put'] }] },
  };
  const rated = { ...facts, rows: [candidate] };
  const provenance = { mode: 'session', viewerId: 'reader' } as const;
  const viewerProjection = collectionViewerProjection(rated, provenance, 'reader', true);
  expect(renderViewer(viewerProjection)).not.toMatch(/<(a|button|form)\b/);
  for (const layout of ['list', 'grid'] as const) {
    const html = renderToStaticMarkup(
      createElement(CollectionReadMembers, {
        members: members as CollectionMember[],
        collection: { builtinKind: 'liked' },
        viewerProjection,
        layout,
        onCopy() {},
      }),
    );
    expect(html).toContain('Currently reading');
    expect(html.match(/Your rating: 0 \/ 10/g)).toHaveLength(1);
    expect(html).toContain('First curator note.');
  }
  expect(renderViewer(collectionViewerProjection(rated, provenance, 'other', true))).toBe('');
  expect(renderViewer(collectionViewerProjection(rated, provenance, 'reader', false))).toBe('');
});

test('subject destination returns to the same filtered page, layout, cursor and occurrence', () => {
  const source = `/en/collections/${collectionId}?cursor=page-two&layout=grid&type=schema%3ABook&f.schema%3Agenre=fiction`;
  const returnTo = collectionMemberReturnAddress(source, memberIds[1]!);
  expect(returnTo).toContain('cursor=page-two');
  expect(returnTo).toContain('layout=grid');
  expect(returnTo).toContain('f.schema%3Agenre=fiction');
  expect(returnTo?.endsWith(`#collection-member-${memberIds[1]}`)).toBe(true);
  const via = subjectVisitReturn(returnTo, 'en');
  expect(via).toBe(returnTo);
  const destination = collectionViewerActionHref(`/en/subjects/${subjectId}/repeated-work`, via);
  expect(new URL(destination!, 'https://rezics.test').searchParams.get('via')).toBe(returnTo);
});

function sessionEnv(): Partial<SessionEnv> {
  return {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'collection:read',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'configured',
    SESSIONS: {
      idFromName: () => 'session',
      get: () => ({
        credential: async () => ({ status: 'active', accessToken: 'fixture', subject: 'reader', csrfToken: 'csrf' }),
      }),
    } as SessionEnv['SESSIONS'],
  };
}

function collectionReadSource(failPrivateProjection = false) {
  const requests: Request[] = [];
  const memberCalls: { authorization: string | null; cursor: string | null; limit: string | null }[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      const url = new URL(request.url);
      const authorization = request.headers.get('authorization');
      if (url.pathname === `/v1/collections/${collectionId}/members`) {
        memberCalls.push({
          authorization,
          cursor: url.searchParams.get('cursor'),
          limit: url.searchParams.get('limit'),
        });
        if (url.searchParams.get('cursor') === 'expired')
          return Response.json({ code: 'stale_cursor' }, { status: 409 });
        if (authorization && failPrivateProjection) return Response.json({ unavailable: true }, { status: 503 });
        return Response.json({
          members,
          next: 'page-three',
          ...(authorization ? { viewerFacts: facts } : {}),
        });
      }
      if (url.pathname === '/v1/viewerActions') return Response.json({ resources: [] });
      if (url.pathname.startsWith('/v1/follows/')) return Response.json({ code: 'not_found' }, { status: 404 });
      if (url.pathname === `/v1/collections/${collectionId}`)
        return Response.json({
          collection: {
            id: collectionId,
            ...curatedCollectionFields(),
            curatorAccountId: 'curator',
            title: 'Shared Collection',
            description: null,
            visibility: 'public',
            memberCount: 8,
            revision: 3,
            createdAt: stamp,
            updatedAt: stamp,
          },
        });
      return Response.json({ code: 'not_found' }, { status: 404 });
    },
  });
  return { client, memberCalls, requests };
}

test('one bounded authenticated member-page projection preserves public duplicate occurrences and pagination', async () => {
  const { client, memberCalls, requests } = collectionReadSource();
  const page = await loadEditableCollectionPage(
    client,
    new Request(`https://rezics.test/en/collections/${collectionId}?cursor=page-two`, {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    }),
    sessionEnv(),
    { id: collectionId, cursor: 'page-two' },
  );
  if ('preparing' in page) throw new Error('Expected a curated Collection page');
  expect(page.visibility).toBeNull();
  expect(page.members.map(({ id, note, subjectId: source }) => [id, note, source])).toEqual([
    [memberIds[0], 'First curator note.', subjectId],
    [memberIds[1], 'Second curator note.', subjectId],
  ]);
  expect(page.next).toBe('page-three');
  expect(page.viewerFacts).toEqual(facts);
  expect(memberCalls).toHaveLength(2);
  expect(requests.every((request) => request.cache === 'no-store' && request.redirect === 'manual')).toBe(true);
  expect(memberCalls.map(({ authorization, cursor, limit }) => [Boolean(authorization), cursor, limit])).toEqual([
    [false, 'page-two', '100'],
    [true, 'page-two', '100'],
  ]);
});

test('a stale visitor cursor restarts both public members and signed-in personal facts on the first page', async () => {
  const { client, memberCalls } = collectionReadSource();
  const page = await loadEditableCollectionPage(
    client,
    new Request(`https://rezics.test/en/collections/${collectionId}?cursor=expired`, {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    }),
    sessionEnv(),
    { id: collectionId, cursor: 'expired' },
  );
  expect(memberCalls.map(({ authorization, cursor }) => [Boolean(authorization), cursor])).toEqual([
    [false, 'expired'],
    [false, null],
    [true, null],
  ]);
  expect(page).toMatchObject({ firstPage: true, viewerFacts: facts });
});

test('a failed private projection does not fail or empty the admitted public Collection page', async () => {
  const { client } = collectionReadSource(true);
  const page = await loadEditableCollectionPage(
    client,
    new Request(`https://rezics.test/en/collections/${collectionId}?cursor=page-two`, {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    }),
    sessionEnv(),
    { id: collectionId, cursor: 'page-two' },
  );
  if ('preparing' in page) throw new Error('Expected a curated Collection page');
  expect(page.memberState).toBe('ready');
  expect(page.members.map(({ id }) => id)).toEqual(memberIds);
  expect(page.viewerFacts).toBeUndefined();
});

test('filtered rows without native occurrence IDs return to their bounded page without a fabricated anchor', () => {
  const source = `/en/collections/${collectionId}?cursor=page-two&layout=grid&f.schema%3Agenre=fiction`;
  const address = collectionMemberReturnAddress(source);
  expect(address).toBe(source);
  expect(subjectVisitReturn(address, 'en')).toBe(source);
});

import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { renderToStaticMarkup } from 'react-dom/server';
import * as v from 'valibot';
import { m } from '../src/paraglide/messages.js';
import { getLocale } from '../src/paraglide/runtime.js';
import { sameBookDocument, type StudioResult } from '../src/studio/contract';
import { BookOrganizer } from '../src/studio/book-organizer';
import { StudioController } from '../src/studio/controller';
import {
  hostedBookDocument,
  hostedDocumentTarget,
  hostedDraftPointRequest,
  hostedOpeningRevisionId,
  hostedOpeningVisibility,
  hostedOutlineWindowPage,
  hostedOwnerBookResponse,
  hostedOwnerInventoryResponse,
  hostedPublicationPointRequest,
  hostedRootAppendRequest,
  hostedTarget,
  sameHostedSource,
  sameHostedTarget,
  type HostedBook,
  type HostedBookNative,
  type HostedOwnedBook,
  type HostedPublish,
  type HostedRevise,
  type HostedTarget,
} from '../src/studio/hosted-contract';
import { createHostedBookNative } from '../src/studio/hosted-native';
import { hostedBookStructure } from '../src/studio/hosted-structure';
import { openHostedStudio, type StudioDocumentPort } from '../src/studio/hosted-workspace';
import { StudioPublication } from '../src/studio/publication';

const id = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
const catalogueId = id(1);
const revision = { catalogueId, revisionId: id(2), kind: 'structure' as const, sourceRevisionId: null };
const viewer = { accountId: id(3), authnEpoch: 7 };
const unpublished = {
  catalogueId,
  threadId: null,
  documentRevisionId: id(4),
  title: 'Manuscript',
  visibility: 'draft' as const,
  createdAt: '2026-01-01T00:00:00Z',
  headRevisionId: revision.revisionId,
  publicationId: null,
};
const opening = {
  ...unpublished,
  visibility: 'published' as const,
  publishedRevisionId: unpublished.documentRevisionId,
  openingChanged: false,
};
const owner: HostedOwnedBook = { viewer, item: opening, scope: { kind: 'all-homes', route: 0, crossHome: 'complete' } };
const exact = { revisionId: id(5), sha256: 'a'.repeat(64) };
const document = { catalogueId, documentId: id(6), ...exact };
// Colliding source IDs and digests must stay distinct even in the same release.
const post = { threadId: catalogueId, postId: document.documentId, ...exact };
const chapter = {
  occurrenceId: id(7),
  kind: 'chapter' as const,
  position: 0,
  parentId: null,
  title: 'Original',
  target: document,
};
const reuse = { ...chapter, occurrenceId: id(8), position: 1, title: 'Discussion', target: post };
const structure: HostedBook = { revision, placements: [chapter, reuse] };
const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
const signal = new AbortController().signal;

test('exact Studio sources keep both namespaces and reject mixed, foreign and opening chapter operands', () => {
  expect(v.parse(hostedOwnerBookResponse, owner)).toEqual(owner);
  const foreignViewer = { ...viewer, accountId: '00000000-0000-8000-8000-000100000005' };
  expect(v.is(hostedOwnerBookResponse, { ...owner, viewer: foreignViewer })).toBe(false);
  expect(
    v.is(hostedOwnerInventoryResponse, {
      viewer: foreignViewer,
      scope: owner.scope,
      items: [opening],
      nextCursor: null,
    }),
  ).toBe(false);
  expect(hostedOpeningVisibility(opening)).toBe('published');
  expect(hostedOpeningRevisionId(opening)).toBe(opening.documentRevisionId);
  const correction = { ...opening, documentRevisionId: id(20), openingChanged: true };
  expect(v.parse(hostedOwnerBookResponse, { ...owner, item: correction }).item).toEqual(correction);
  expect(hostedOpeningRevisionId(correction)).toBe(opening.publishedRevisionId);
  for (const item of [
    { ...opening, openingChanged: true },
    { ...opening, visibility: 'draft' },
    { ...correction, publishedRevisionId: foreignViewer.accountId },
    { ...unpublished, visibility: 'published' },
  ])
    expect(v.is(hostedOwnerBookResponse, { ...owner, item })).toBe(false);
  expect(v.is(hostedOwnerBookResponse, { ...owner, item: { ...opening, postRevisionId: id(9) } })).toBe(false);
  expect(v.is(hostedOwnerBookResponse, { ...owner, item: { ...opening, visibility: 'protected' } })).toBe(false);
  expect(v.is(hostedDocumentTarget, { ...document, documentId: catalogueId })).toBe(true);
  expect(v.is(hostedTarget, { ...document, ...post })).toBe(false);
  expect(sameHostedSource(document, post)).toBe(false);
  expect(sameHostedSource(post, { ...post, threadId: id(21) })).toBe(false);
  expect(sameHostedSource(document, { ...document, revisionId: id(21) })).toBe(true);
  expect(sameHostedTarget(document, { ...document, revisionId: id(21) })).toBe(false);
  expect(sameHostedTarget(document, { ...document, sha256: 'b'.repeat(64) })).toBe(false);
  expect(sameBookDocument(document, hostedBookDocument(post))).toBe(false);
  expect(sameBookDocument(document, { ...document, catalogueId: id(22) })).toBe(false);

  const envelope = { catalogueId, expectedViewer: viewer, idempotencyKey: crypto.randomUUID() };
  for (const target of [
    { ...document, documentId: catalogueId },
    { ...document, documentId: 'invalid' },
    { ...document, catalogueId: id(90) },
    { ...document, revisionId: '00000000-0000-8000-8000-000100000005' },
    { ...document, postId: post.postId },
  ]) {
    const body = {
      occurrenceId: chapter.occurrenceId,
      target,
      title: chapter.title,
      expectedRevisionId: revision.revisionId,
    };
    expect(v.is(hostedRootAppendRequest, { ...envelope, body })).toBe(false);
    expect(v.is(hostedDraftPointRequest, { ...envelope, kind: 'update', body })).toBe(false);
    expect(
      v.is(hostedPublicationPointRequest, {
        ...envelope,
        kind: 'replace',
        body: {
          occurrenceId: chapter.occurrenceId,
          target,
          expectedRevisionId: revision.revisionId,
          expectedPublicationId: id(91),
        },
      }),
    ).toBe(false);
    expect(
      v.is(hostedOutlineWindowPage, {
        ...revision,
        items: [{ ...chapter, target, availability: 'available' }],
        nextCursor: null,
      }),
    ).toBe(false);
    expect(() => hostedBookStructure({ revision, placements: [{ ...chapter, target }] })).toThrow();
  }
});

test('the native outline keeps both exact source types and refuses to send a foreign manuscript to Content', async () => {
  const calls: string[] = [];
  const native = createHostedBookNative(
    createKernelClient('https://kernel.invalid', {
      fetch: (async (input) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        calls.push(path);
        if (path.endsWith('/outline'))
          return Response.json({
            ...revision,
            items: structure.placements.map((item) => ({ ...item, availability: 'available' })),
            nextCursor: null,
          });
        return Response.json(revision);
      }) as typeof fetch,
    }),
  );
  const loaded = await native.read({ catalogueId, kind: 'structure' }, signal);
  expect(loaded).toEqual(ok({ ...structure, defaultLanguages: {} }));
  const foreign = { ...document, catalogueId: id(90) };
  expect(
    await native.revise(
      catalogueId,
      {
        expectedRevisionId: revision.revisionId,
        placements: [{ ...chapter, target: foreign }],
      },
      crypto.randomUUID(),
      signal,
    ),
  ).toMatchObject({ ok: false, error: { kind: 'invalid' } });
  expect(
    await native.bindLanguage!(
      catalogueId,
      chapter.occurrenceId,
      {
        expectedRevisionId: revision.revisionId,
        language: 'en',
        title: 'Foreign',
        target: foreign,
      },
      crypto.randomUUID(),
      signal,
    ),
  ).toMatchObject({ ok: false, error: { kind: 'invalid' } });
  expect(calls).toEqual([`/v1/hostedCatalogues/${catalogueId}`, `/v1/hostedCatalogues/${catalogueId}/outline`]);
});

async function visit(visibility: 'draft' | 'published' = 'published', reusedDraft = false) {
  const state = {
    // Withdrawal leaves an existing chapter release in storage. Its manifest is no longer public.
    owner: {
      ...owner,
      item: visibility === 'published' ? opening : { ...unpublished, publicationId: id(19) },
    } as HostedOwnedBook,
    draft: structure,
    readback: null as { occurrenceId: string; target: HostedTarget } | null,
    postCalls: 0,
  };
  const writes: HostedRevise[] = [];
  const releases: { body: HostedPublish; key: string }[] = [];
  const unexpected = async (): Promise<never> => {
    state.postCalls++;
    throw new Error('Unexpected document lookup');
  };
  const documents: StudioDocumentPort = {
    isCurrent: () => true,
    open: unexpected,
    documents: unexpected,
    versions: unexpected,
    revision: unexpected,
    saveDraft: unexpected,
    createDraft: unexpected,
  };
  const native: HostedBookNative = {
    listHistory: unexpected,
    listOwn: unexpected,
    create: unexpected,
    readOwn: async () => ok(state.owner),
    read: async ({ kind }) => {
      if (kind === 'publication' && visibility === 'draft') throw new Error('Withdrawn release is unavailable');
      return ok(state.draft);
    },
    revise: async (_, body, _key, _signal, expected) => {
      expect(expected).toEqual(viewer);
      writes.push(body);
      state.draft = { revision: { ...revision, revisionId: id(11) }, placements: body.placements };
      state.owner = { ...state.owner, item: { ...state.owner.item, headRevisionId: id(11) } };
      return ok(state.draft);
    },
    publish: async (_, body, key, _signal, expected) => {
      expect(expected).toEqual(viewer);
      releases.push({ body, key });
      state.owner = { ...state.owner, item: { ...state.owner.item, publicationId: id(12) } };
      return ok({
        revision: { catalogueId, kind: 'publication', revisionId: id(12), sourceRevisionId: body.expectedRevisionId },
        placements: state.draft.placements.map((item) =>
          item.kind === 'chapter' && item.occurrenceId === state.readback?.occurrenceId
            ? { ...item, target: state.readback.target }
            : item,
        ),
      });
    },
  };
  const result = await openHostedStudio(
    {
      catalogueId,
      accountId: viewer.accountId,
      owner: state.owner,
      native,
      documents,
      isCurrent: () => true,
      input: {
        projectId: catalogueId,
        visitKey: 'author',
        title: opening.title,
        canCreateDraft: false,
        documents: {
          items: reusedDraft
            ? [
                {
                  postId: post.postId,
                  revisionId: post.revisionId,
                  state: 'draft',
                  title: reuse.title,
                  updatedAt: opening.createdAt,
                },
              ]
            : [],
          nextCursor: null,
        },
        publications: { items: [], nextCursor: null },
      },
      resolveTarget: async (target) => ('documentId' in target ? ok(target) : unexpected()),
      admitPublicRelease: async () => true,
    },
    signal,
  );
  if (!result.ok) throw new Error(result.error.message);
  const { input, port, bookPort } = result.value.workspace;
  const controller = new StudioController(input, port, bookPort);
  controller.connect();
  const markup = () =>
    renderToStaticMarkup(<StudioPublication controller={controller} state={controller.snapshot()} />);
  return { state, writes, releases, controller, port, markup };
}

test('a manuscript opening cannot authorize Post actions or a release from a private or changed author visit', async () => {
  const f = await visit('draft');
  expect(f.controller.snapshot().selected).toBeNull();
  expect(f.controller.snapshot().documents.items).toEqual([]);
  expect(f.port.canEditBookCatalogueSubjects?.(catalogueId)).toBe(false);
  expect(f.markup()).toContain('Publish the Book opening');
  f.controller.selectBookChapters(null, true);
  expect(await f.controller.reviewPublication()).toBe(false);
  expect(f.releases).toHaveLength(0);
  expect(f.state.postCalls).toBe(0);

  for (const replacement of [
    { ...owner, item: { ...opening, documentRevisionId: id(20), publishedRevisionId: id(20) } },
    { ...owner, item: unpublished },
    { ...owner, viewer: { ...viewer, authnEpoch: 8 } },
  ]) {
    const live = await visit();
    live.controller.selectBookChapters(null, true);
    live.state.owner = replacement;
    expect(await live.controller.reviewPublication()).toBe(false);
    expect(live.controller.snapshot().review).toBeNull();
    expect(live.releases).toHaveLength(0);
  }
});

test('organizing a mixed Book preserves source identity, reviews exact versions and recovers a mismatched receipt with the same key', async () => {
  const { controller, writes, releases, state, markup } = await visit('published', true);
  for (const replacement of [hostedBookDocument(post), { ...document, documentId: id(90) }]) {
    expect(await controller.organize({ kind: 'pin', occurrenceId: chapter.occurrenceId, document: replacement })).toBe(
      false,
    );
  }
  expect(writes).toHaveLength(0);
  const next = { ...document, revisionId: id(10) };
  expect(await controller.organize({ kind: 'pin', occurrenceId: chapter.occurrenceId, document: next })).toBe(true);
  expect(writes).toEqual([
    { expectedRevisionId: revision.revisionId, placements: [{ ...chapter, target: next }, reuse] },
  ]);
  expect(releases).toHaveLength(0);

  // A private title edit does not replace the opening that admitted this chapter review.
  state.owner = {
    ...owner,
    item: {
      ...opening,
      headRevisionId: id(11),
      title: 'Private title',
      documentRevisionId: id(20),
      openingChanged: true,
    },
  };
  controller.selectBookChapters(null, true);
  expect(await controller.reviewPublication()).toBe(true);
  const entries = controller.snapshot().review!.entries;
  expect(entries.map((entry) => entry.document)).toEqual([next, hostedBookDocument(post)]);
  const review = markup();
  expect(review).toContain('Manuscript document ID');
  expect(review).toContain(m.studio_revision_post({}, { locale: getLocale() }));
  expect(review).toContain('Later edits stay private');
  state.readback = { occurrenceId: chapter.occurrenceId, target: { ...next, documentId: id(90) } };
  expect(await controller.publish()).toBe(false);
  expect(controller.snapshot().issue?.kind).toBe('uncertain');
  expect(controller.snapshot().published).toBeNull();
  state.readback = null;
  expect(await controller.publish()).toBe(true);
  expect(releases).toHaveLength(2);
  expect(releases[1]).toEqual(releases[0]!);
  expect(releases[0]!.body).toEqual({
    expectedRevisionId: id(11),
    expectedPublicationId: null,
    occurrenceIds: [id(7), id(8)],
  });
  expect(controller.snapshot().published?.entries).toEqual(entries);
  expect(controller.snapshot().documents.items).toHaveLength(1);
  expect(controller.snapshot().documents.items[0]).toMatchObject({ postId: post.postId, state: 'draft' });
  expect(state.postCalls).toBe(0);
});

test('only the Post row opens the discussion editor and a different Thread cannot confirm the release', async () => {
  const { controller, state } = await visit();
  const html = renderToStaticMarkup(
    <BookOrganizer controller={controller} state={controller.snapshot()} onOpen={() => {}} onOrganize={() => {}} />,
  );
  expect(html).toContain('<span>Original</span>');
  const controls = html.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
  expect(controls.some((button) => button.includes('<span>Original</span>'))).toBe(false);
  expect(controls.some((button) => button.includes('<span>Discussion</span>'))).toBe(true);

  controller.selectBookChapters(null, true);
  expect(await controller.reviewPublication()).toBe(true);
  state.readback = { occurrenceId: reuse.occurrenceId, target: { ...post, threadId: id(40) } };
  expect(await controller.publish()).toBe(false);
  expect(controller.snapshot().issue?.kind).toBe('uncertain');
  expect(controller.snapshot().published).toBeNull();
});

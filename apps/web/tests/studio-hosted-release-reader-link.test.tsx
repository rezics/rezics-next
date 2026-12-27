import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import type { PublicationRecord, StudioResult } from '../src/studio/contract';
import { StudioController } from '../src/studio/controller';
import type { HostedBook, HostedBookNative, HostedOwnedBook } from '../src/studio/hosted-contract';
import { HostedReleaseReaderLinkProjection } from '../src/studio/hosted-release-reader-link';
import { HostedReleaseReaderLink } from '../src/studio/hosted-release-reader-link-action';
import { publicHostedReleaseAdmission } from '../src/studio/hosted-release-reader-link-admission';
import { openHostedStudio, type StudioDocumentPort } from '../src/studio/hosted-workspace';
import { StudioWorkspace } from '../src/studio/workspace';
import { setLocale, type Locale } from '../src/paraglide/runtime.js';

const id = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
const [catalogueId, structureId, releaseId, nextId, occurrenceId] = [id(1), id(2), id(3), id(4), id(5)] as const;
const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
const fail = (kind: 'unavailable' | 'uncertain' | 'stale' = 'unavailable'): StudioResult<never> => ({
  ok: false,
  error: { kind, message: kind },
});
const structure: HostedBook = {
  revision: { catalogueId, revisionId: structureId, kind: 'structure', sourceRevisionId: null },
  placements: [
    {
      occurrenceId,
      parentId: null,
      position: 0,
      title: 'Opening',
      kind: 'chapter',
      target: { threadId: id(6), postId: id(7), revisionId: id(8), sha256: 'a'.repeat(64) },
    },
  ],
};
const release: HostedBook = {
  ...structure,
  revision: { catalogueId, revisionId: releaseId, kind: 'publication', sourceRevisionId: structureId },
};

async function fixture(
  initial: HostedBook | null = release,
  visibility: 'published' | 'draft' | 'protected' = 'published',
  publicStatus = 200,
) {
  const state = {
    current: true,
    live: initial,
    failure: null as 'uncertain' | 'stale' | null,
    beforePublic: undefined as (() => Promise<void>) | undefined,
  };
  const publicRequests: Request[] = [];
  const commands: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      publicRequests.push(new Request(input, init));
      await state.beforePublic?.();
      return Response.json(state.live?.revision, { status: publicStatus });
    },
  });
  const owned = (): HostedOwnedBook => ({
    scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
    viewer: { accountId: catalogueId, authnEpoch: 1 },
    item: {
      catalogueId,
      threadId: id(6),
      createdAt: '2026-11-13T01:02:03Z',
      postRevisionId: id(9),
      postVisibility: visibility,
      headRevisionId: structureId,
      publicationId: state.live?.revision.revisionId ?? null,
    },
  });
  const native: HostedBookNative = {
    listHistory: async () => fail(),
    listOwn: async () => fail(),
    readOwn: async () => ok(owned()),
    read: async (selection) => ok(selection.kind === 'structure' ? structure : state.live!),
    create: async () => fail(),
    revise: async () => fail(),
    publish: async (_id, body, key) => {
      commands.push(key);
      if (state.failure === 'stale') return fail('stale');
      state.live = {
        revision: { ...release.revision, revisionId: nextId },
        placements: body.occurrenceIds.length ? structure.placements : [],
      };
      return state.failure ? fail(state.failure) : ok(state.live);
    },
  };
  const documents: StudioDocumentPort = {
    isCurrent: () => state.current,
    documents: async () => ok({ items: [], nextCursor: null }),
    open: async () => fail(),
    createDraft: async () => fail(),
    saveDraft: async () => fail(),
    versions: async () => ok({ items: [], nextCursor: null }),
    revision: async () => fail(),
  };
  const opened = await openHostedStudio(
    {
      catalogueId,
      accountId: catalogueId,
      native,
      documents,
      resolveTarget: async () => fail(),
      isCurrent: () => state.current,
      admitPublicRelease: (address, signal) => publicHostedReleaseAdmission(client, address, signal),
      input: {
        visitKey: 'release-reader',
        projectId: catalogueId,
        title: 'Book Studio',
        documents: { items: [], nextCursor: null },
        publications: { items: [], nextCursor: null },
        canCreateDraft: false,
      },
    },
    new AbortController().signal,
  );
  if (!opened.ok) throw new Error(opened.error.message);
  const workspace = opened.value.workspace;
  const controller = new StudioController(workspace.input, workspace.port, workspace.bookPort);
  controller.connect();
  const html = (locale: Locale = 'en') =>
    renderToStaticMarkup(createElement(HostedReleaseReaderLink, { binding: workspace.hostedReleaseReader!, locale }));
  return { state, workspace, controller, html, commands, publicRequests };
}

test('Studio exposes one localized exact release link, preserving draft structure and selection with metadata-only admission', async () => {
  const f = await fixture();
  setLocale('en', { reload: false });
  const mounted = renderToStaticMarkup(createElement(StudioWorkspace, f.workspace));
  expect(mounted.match(/View published Book/g)).toHaveLength(1);
  expect(f.html()).toContain('target="_blank" rel="noopener"');
  expect(mounted).toContain(`href="/en/books/${catalogueId}/read?release=${releaseId}"`);
  expect(f.html('zh-Hant')).toContain(`href="/zh-Hant/books/${catalogueId}/read?release=${releaseId}"`);
  expect(f.html('zh-Hant')).toContain('閱讀已發布的書籍');
  expect(mounted).toContain(
    `release=${releaseId}&amp;occurrence=${occurrenceId}&amp;view=chapter&amp;bodyPost=${id(7)}&amp;bodyRevision=${id(8)}&amp;bodySha256=${'a'.repeat(64)}`,
  );
  expect(f.commands).toEqual([]);
  expect(f.publicRequests).toHaveLength(1);
  const request = f.publicRequests[0]!;
  expect(new URL(request.url).pathname).toBe(`/v1/hostedCatalogues/${catalogueId}`);
  expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({ kind: 'publication', revisionId: releaseId });
  expect(request.headers.has('authorization')).toBe(false);
  expect(request.cache).toBe('no-store');
});

test('owner-only reads, missing publications and empty withdrawal manifests do not expose the action', async () => {
  for (const status of [403, 404, 503]) expect((await fixture(release, 'published', status)).html()).toBe('');
  for (const [initial, visibility] of [
    [null, 'published'],
    [release, 'draft'],
    [release, 'protected'],
    [{ ...release, placements: [] }, 'published'],
  ] as const) {
    const f = await fixture(initial, visibility);
    expect(f.html()).toBe('');
    expect(f.publicRequests).toHaveLength(0);
  }
});

async function reviewReplacement(controller: StudioController) {
  controller.toggleOccurrence(occurrenceId, true);
  await controller.reviewPublication();
  const review = controller.snapshot().review;
  expect(review?.expectedPublicationRevision).toBe(releaseId);
  expect(review?.target).toEqual({
    kind: 'book',
    catalogueId,
    structureRevision: structureId,
    chapters: [{ occurrenceId, document: { postId: id(7), revisionId: id(8), sha256: 'a'.repeat(64) } }],
  });
  expect(review?.withdrawal).toBeUndefined();
}

test('a confirmed replacement advances the exact href; failed and uncertain commands withhold it until reconfirmed', async () => {
  for (const failure of ['stale', 'uncertain', null] as const) {
    const f = await fixture();
    await reviewReplacement(f.controller);
    expect(f.commands).toEqual([]);
    f.state.failure = failure;
    expect(await f.controller.publish()).toBe(failure === null);
    expect(f.commands).toHaveLength(1);
    if (failure === null) expect(f.html()).toContain(`?release=${nextId}`);
    else expect(f.html()).toBe('');
    if (failure === 'uncertain') {
      f.state.failure = null;
      expect(await f.controller.publish()).toBe(true);
      expect(f.commands).toHaveLength(2);
      expect(f.commands[1]).toBe(f.commands[0]);
      expect(f.html()).toContain(`?release=${nextId}`);
    }
    expect([...f.controller.snapshot().selectedOccurrences]).toEqual([occurrenceId]);
    expect(f.controller.snapshot().structure?.revision).toBe(structureId);
  }
});

test('withdrawal removes the action while preserving the draft', async () => {
  const f = await fixture();
  await f.controller.reviewWithdrawal();
  const review = f.controller.snapshot().review;
  expect(review?.expectedPublicationRevision).toBe(releaseId);
  expect(review?.withdrawal).toEqual({ publicationId: releaseId, revision: releaseId });
  expect(review?.target).toEqual({ kind: 'book', catalogueId, structureRevision: structureId, chapters: [] });
  expect(review?.entries).toEqual([]);
  expect(f.html()).toContain(`?release=${releaseId}`);
  expect(f.commands).toEqual([]);
  expect(await f.controller.publish()).toBe(true);
  expect(f.html()).toBe('');
  expect(f.controller.snapshot().structure?.placements).toHaveLength(1);
});

test('late anonymous admission cannot expose a release after the author visit retires', async () => {
  const f = await fixture();
  await reviewReplacement(f.controller);
  const started = Promise.withResolvers<void>(),
    finish = Promise.withResolvers<void>();
  f.state.beforePublic = () => {
    started.resolve();
    return finish.promise;
  };
  const pending = f.controller.publish();
  await started.promise;
  expect(f.html()).toBe('');
  f.state.current = false;
  finish.resolve();
  expect(await pending).toBe(false);
  expect(f.html()).toBe('');
  f.state.current = true;
  expect(f.html()).toBe('');
});

test('chapter links use the selected published body and its language only for the admitted release', async () => {
  const f = await fixture();
  const publication = f.workspace.input.currentBookPublication!;
  const selected = { postId: id(20), revisionId: id(21), sha256: 'b'.repeat(64) };
  const chapter = { document: selected, occurrenceId: id(22), title: 'The pier', bodyLanguage: 'fr' };
  const render = (revision: string) =>
    renderToStaticMarkup(
      <HostedReleaseReaderLink
        binding={f.workspace.hostedReleaseReader!}
        selected={selected}
        publication={{ ...publication, revision, entries: [...publication.entries, chapter] }}
        locale="en"
      />,
    );
  expect(render(releaseId)).toContain(
    `occurrence=${id(22)}&amp;view=chapter&amp;bodyLanguage=fr&amp;bodyPost=${id(20)}&amp;bodyRevision=${id(21)}&amp;bodySha256=${'b'.repeat(64)}`,
  );
  expect(render(releaseId)).not.toContain(`occurrence=${occurrenceId}`);
  expect(render(nextId)).not.toContain('occurrence=');
  f.state.current = false;
  expect(render(releaseId)).toBe('');
});

test('an original Book links the exact admitted manuscript in a mixed release and withholds invalid manifests', async () => {
  const draft = {
    catalogueId,
    threadId: null,
    documentRevisionId: id(9),
    createdAt: '2026-11-13T01:02:03Z',
    title: 'The harbour',
    visibility: 'draft',
    headRevisionId: structureId,
    publicationId: releaseId,
  } as const;
  const owner = {
    ...draft,
    visibility: 'published',
    publishedRevisionId: draft.documentRevisionId,
    openingChanged: false,
  } as const;
  const selected = { catalogueId, documentId: id(7), revisionId: id(8), sha256: 'a'.repeat(64) };
  const post = { postId: id(7), revisionId: id(8), sha256: selected.sha256 };
  const chapter = { document: selected, occurrenceId: id(22), title: 'The pier', bodyLanguage: 'fr' };
  const publication: PublicationRecord = {
    publicationId: releaseId,
    revision: releaseId,
    publishedAt: null,
    state: 'published',
    entries: [{ document: post, occurrenceId, title: 'First light' }, chapter],
  };
  const admitted: string[] = [];
  const binding = new HostedReleaseReaderLinkProjection(
    catalogueId,
    () => true,
    async (address) => {
      admitted.push(address.releaseRevisionId);
      return true;
    },
  );
  const signal = new AbortController().signal;
  const render = (record: PublicationRecord) =>
    renderToStaticMarkup(
      <HostedReleaseReaderLink binding={binding} selected={selected} publication={record} locale="en" />,
    );
  await binding.confirm(draft, publication, signal);
  expect(render(publication)).toBe('');
  expect(admitted).toEqual([]);
  await binding.confirm(owner, publication, signal);
  expect(render(publication)).toContain(
    `release=${releaseId}&amp;occurrence=${id(22)}&amp;view=chapter&amp;bodyLanguage=fr&amp;bodyDocument=${id(7)}&amp;bodyRevision=${id(8)}&amp;bodySha256=${selected.sha256}`,
  );
  expect(render(publication)).not.toContain('bodyPost=');
  expect(render({ ...publication, publicationId: nextId })).not.toContain('occurrence=');
  const invalidManifests = [
    { ...selected, catalogueId: id(88) },
    { ...selected, documentId: catalogueId },
    { ...selected, postId: post.postId },
    { ...post, catalogueId },
  ].map((document) => ({ ...publication, entries: [{ ...chapter, document }] }));
  for (const invalid of invalidManifests) {
    expect(render(invalid)).toContain(`?release=${releaseId}`);
    expect(render(invalid)).not.toContain('The pier');
    expect(render(invalid)).not.toContain('occurrence=');
  }
  for (const invalid of invalidManifests) {
    await binding.confirm(owner, invalid, signal);
    expect(render(invalid)).toBe('');
  }
  expect(admitted).toEqual([releaseId]);
});

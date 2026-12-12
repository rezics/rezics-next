import { expect, mock, test } from 'bun:test';
import { useState } from 'react';
import { dirname } from 'node:path';
import * as start from '../.storybook/react-start';
import {
  knowledgeBody,
  knowledgeDocumentId,
  knowledgeRevisionId,
  knowledgeSubjectId,
} from '../src/stories/content/knowledge/knowledge-document-fixtures';
import { m } from '../src/paraglide/messages.js';
import type { KnowledgePrivateHead } from '../src/knowledge/private-knowledge';
import type { KnowledgePublicProvenance } from '../src/knowledge/public-read';
import type {
  KnowledgePrivateOperations,
  KnowledgePrivatePageAccess,
  KnowledgePrivatePageAddress,
} from '../src/knowledge/private-page';
import type {
  KnowledgePublicationIntent,
  KnowledgePublicationPreviewInput,
  KnowledgePublicationPreviewResult,
  KnowledgePublicationResult,
} from '../src/knowledge/publication';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const en = { locale: 'en' } as const;
const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const revisionB = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const publicationA = '0192f3a0-6c1e-7b2a-9d4e-000000000020';
const publicationB = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const csrfToken = 'publication-session';
const credential = 'original-captured-credential';
const access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }> = {
  state: 'ready',
  viewer,
  csrfToken,
  owner: 'session-1/exposure-1',
  read: 'available',
  createNotebook: 'available',
  listNotebooks: 'available',
  readOutline: 'available',
  createDocument: 'available',
  revise: 'available',
  publication: 'available',
};
const address: KnowledgePrivatePageAddress = { kind: 'resume', notebookId, documentId: knowledgeDocumentId };
const exact = (revisionId: string) => `/en/knowledge/documents/${knowledgeDocumentId}?revisionId=${revisionId}`;
const initialHead = (): KnowledgePrivateHead => ({
  accountId: viewer,
  notebookId,
  documentId: knowledgeDocumentId,
  revisionId: knowledgeRevisionId,
  publicationId: null,
  title: 'Saved version A',
  language: 'en',
  licence: 'CC-BY-SA-4.0',
  subjectIds: [knowledgeSubjectId],
  body: knowledgeBody('Only saved A belongs in publication review.'),
});
const previewSha256 = 'b'.repeat(64);
function previewOf(
  head: KnowledgePrivateHead,
  provenance?: KnowledgePublicProvenance,
): KnowledgePublicationPreviewResult {
  return {
    state: 'ready',
    preview: {
      previewSha256,
      document: {
        documentId: head.documentId,
        revisionId: head.revisionId,
        title: head.title,
        language: head.language,
        licence: head.licence,
        subjectIds: head.subjectIds,
        body: head.body,
        references: head.references ?? [],
        sourceSha256: head.sha256 ?? 'a'.repeat(64),
        subjectId: knowledgeSubjectId,
        ...(provenance ? { provenance } : {}),
      },
    },
  };
}
function fixture(
  select?: KnowledgePrivateOperations['selectPublication'],
  preview?: KnowledgePrivateOperations['preview'],
) {
  let head = initialHead();
  let reads = 0;
  const calls: KnowledgePublicationIntent[] = [];
  const operations: KnowledgePrivateOperations = {
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({
      state: 'ready',
      viewer,
      csrfToken,
      credential: `${credential}-${++reads}`,
      head: structuredClone(head),
    }),
    preview: preview ?? (async () => previewOf(head)),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async (intent) => {
      head = {
        ...head,
        title: intent.title,
        language: intent.language,
        body: intent.body,
        licence: intent.licence,
        revisionId: revisionB,
      };
      return { state: 'acknowledged', receipt: { documentId: head.documentId, revisionId: revisionB } };
    },
    selectPublication: async (intent) => {
      calls.push(intent);
      if (select) return select(intent);
      head = {
        ...head,
        publicationId: intent.revisionId === null ? null : head.publicationId === null ? publicationA : publicationB,
      };
      return {
        state: 'acknowledged',
        receipt: { documentId: head.documentId, publicationId: head.publicationId, revisionId: intent.revisionId },
      };
    },
  };
  return {
    operations,
    calls,
    change: (next: Partial<KnowledgePrivateHead>) => {
      head = { ...head, ...next };
    },
  };
}

test('document shortcuts move focus without reading revisions, projecting a publication or changing the draft', async () => {
  const page = await harness();
  const previews = mock(async () => previewOf(initialHead()));
  const history = mock(async () => ({ state: 'unavailable' as const }));
  const source = fixture(undefined, previews);
  const read = mock(source.operations.read);
  const revise = mock(source.operations.revise);
  const operations = { ...source.operations, read, revise, history: { read: history, compare: history } };
  try {
    const view = await page.mount(address, operations, { ...access, history: 'available' });
    const title = await view.findInput(m.knowledge_private_document_title({}, en));
    const draft = 'What changes between the first quiet promise and the final decision at the station?';
    title.focus();
    await view.setInput(title, draft);
    title.setSelectionRange(5, 12);
    const editor = document.querySelector('[contenteditable="true"]');
    const publication = document.querySelector('#knowledge-publication')!;
    const tools = publication.closest('details')!;
    const historyJump = view.button(m.knowledge_history_heading({}, en));
    const publicationJump = view.button(m.knowledge_publication_heading({}, en));
    expect(title.type).toBe('text');
    expect(title.maxLength).toBe(512);
    expect(historyJump.getAttribute('aria-controls')).toBe('knowledge-revisions');
    expect(publicationJump.getAttribute('aria-controls')).toBe(publication.id);
    expect(editor).not.toBeNull();
    await view.activate(historyJump);
    expect(title.closest('h1')?.querySelector('bdi')?.textContent).toBe(draft);
    expect(document.activeElement).toBe(view.button(m.knowledge_history_open({}, en)));
    expect(tools.open).toBe(false);
    await view.activate(view.button(m.rwkbactions_return({}, en)));
    expect(document.activeElement).toBe(title);
    expect([title.selectionStart, title.selectionEnd]).toEqual([5, 12]);

    await view.activate(publicationJump);
    expect(tools.open).toBe(true);
    expect(document.activeElement).toBe(publication.querySelector('h2'));
    await view.click(view.button(m.rwkbactions_return({}, en)));
    expect(document.activeElement).toBe(title);
    expect(title.value).toBe(draft);
    expect(tools.open).toBe(true);
    await view.click(view.button(m.rw_knowledge_preview({}, en)));
    await view.activate(publicationJump);
    await view.activate(view.button(m.rwkbactions_return({}, en)));
    expect(document.activeElement).toBe(document.querySelector('article h1'));
    expect(title.closest('[hidden]')).not.toBeNull();
    expect(document.querySelector('[contenteditable="true"]')).toBe(editor);
    expect(read).toHaveBeenCalledTimes(1);
    expect(history).not.toHaveBeenCalled();
    expect(previews).not.toHaveBeenCalled();
    expect(revise).not.toHaveBeenCalled();
    expect(source.calls).toHaveLength(0);
  } finally {
    await page.close();
  }
});

test('review saved A, publish A, save B privately, explicitly update B and withdraw without changing the draft', async () => {
  const page = await harness();
  const source = fixture();
  try {
    const view = await page.mount(address, source.operations);
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Unsaved B');
    const tools = document.querySelector('#knowledge-publication')!.closest('details')!;
    expect(tools.open).toBe(false);
    await view.click(tools.querySelector('summary')!);
    expect(tools.open).toBe(true);
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    view.expectText(m.knowledge_publication_private_review({}, en));
    view.expectText('Saved version A');
    view.expectText('Only saved A belongs in publication review.');
    expect(source.calls).toHaveLength(0);
    await view.click(view.button(m.knowledge_publication_confirm({}, en)));
    await view.findText(m.knowledge_publication_observed({}, en));
    expect(source.calls[0]).toMatchObject({
      expectedHeadRevisionId: knowledgeRevisionId,
      expectedPublicationId: null,
      revisionId: knowledgeRevisionId,
      previewSha256,
    });
    expect(title.value).toBe('Unsaved B');
    view.expectLink(exact(knowledgeRevisionId));
    await view.setInput(title, 'Saved B');
    await view.click(view.button(m.knowledge_private_save({}, en)));
    await view.findText(m.knowledge_private_readback_confirmed({}, en));
    view.expectText(m.knowledge_publication_new_draft({}, en));
    view.expectLink(exact(knowledgeRevisionId));
    view.expectNoLink(exact(revisionB));
    expect(source.calls).toHaveLength(1);
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    await view.click(view.button(m.knowledge_publication_confirm({}, en)));
    await view.findText(publicationB);
    view.expectLink(exact(revisionB));
    view.expectNoLink(exact(knowledgeRevisionId));
    expect(source.calls[1]).toMatchObject({
      expectedHeadRevisionId: revisionB,
      expectedPublicationId: publicationA,
      revisionId: revisionB,
      previewSha256,
    });
    await view.click(view.button(m.knowledge_publication_withdraw_review({}, en)));
    view.expectText(publicationB);
    await view.click(view.button(m.knowledge_publication_confirm_withdraw({}, en)));
    await view.findText(m.knowledge_publication_withdrawn({}, en));
    expect(source.calls[2]).toMatchObject({
      expectedHeadRevisionId: revisionB,
      expectedPublicationId: publicationB,
      revisionId: null,
    });
    expect(source.calls[2]).not.toHaveProperty('previewSha256');
    expect(title.value).toBe('Saved B');
    view.expectNoLink(exact(revisionB));
    expect(JSON.stringify(page.cachedValues())).not.toContain('Only saved A');
  } finally {
    await page.close();
  }
});

test('a reopened editor shows the public revision beside the exact link after a later private save', async () => {
  const page = await harness();
  const source = fixture();
  source.change({ publicationId: publicationA });
  const readPublishedRevision = mock<NonNullable<KnowledgePrivateOperations['readPublishedRevision']>>(
    async () => knowledgeRevisionId,
  );
  try {
    const view = await page.mount(address, { ...source.operations, readPublishedRevision });
    await view.findText(m.knowledge_publication_revision({}, en));
    view.expectValue(m.knowledge_publication_revision({}, en), knowledgeRevisionId);
    view.expectLink(exact(knowledgeRevisionId));
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Private revision B');
    await view.click(view.button(m.knowledge_private_save({}, en)));
    await view.findText(m.knowledge_private_readback_confirmed({}, en));
    view.expectValue(m.knowledge_publication_revision({}, en), knowledgeRevisionId);
    view.expectLink(exact(knowledgeRevisionId));
    view.expectNoLink(exact(revisionB));
    expect(title.value).toBe('Private revision B');
    expect(readPublishedRevision).toHaveBeenCalledTimes(1);
    expect(readPublishedRevision).toHaveBeenCalledWith(
      { documentId: knowledgeDocumentId, publicationId: publicationA, locale: 'en' },
      { viewer, csrfToken },
    );
    expect(source.calls).toHaveLength(0);
    view.expectMissingText(m.knowledge_publication_acknowledged({}, en));
  } finally {
    await page.close();
  }
});

test('publication review awaits an exact projection and retires a preview that replies after a private reread', async () => {
  const page = await harness();
  const pending = Promise.withResolvers<KnowledgePublicationPreviewResult>();
  const attempts: Array<{ input: KnowledgePublicationPreviewInput; expected: { viewer: string; csrfToken: string } }> =
    [];
  const projection = previewOf(
    {
      ...initialHead(),
      body: knowledgeBody('Public projection with an unavailable citation.'),
    },
    {
      documentId: publicationB,
      revisionId: revisionB,
      publicationId: publicationA,
      sourceSha256: 'c'.repeat(64),
    },
  );
  const source = fixture(undefined, async (input, expected) => {
    attempts.push({ input, expected });
    return attempts.length === 1 ? pending.promise : projection;
  });
  source.change({ body: knowledgeBody('Private saved resolver fallback') });
  try {
    const view = await page.mount(address, source.operations);
    await view.findInput('Document title');
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    await view.findText(m.knowledge_publication_preview_loading({}, en));
    expect(attempts).toEqual([
      {
        input: {
          notebookId,
          documentId: knowledgeDocumentId,
          revisionId: knowledgeRevisionId,
          expectedHeadRevisionId: knowledgeRevisionId,
          expectedPublicationId: null,
        },
        expected: { viewer, csrfToken },
      },
    ]);
    view.expectMissingText(m.knowledge_publication_confirm({}, en));
    expect(source.calls).toHaveLength(0);

    source.change({ publicationId: publicationA });
    await view.click(view.button(m.knowledge_publication_reread({}, en)));
    pending.resolve(projection);
    await page.flush();
    view.expectMissingText('Public projection with an unavailable citation.');
    view.expectMissingText(m.knowledge_publication_confirm({}, en));

    await view.click(view.button(m.knowledge_publication_review({}, en)));
    await view.findText('Public projection with an unavailable citation.');
    view.expectText(m.knowledge_history_provenance({}, en));
    expect(attempts[1]?.input.expectedPublicationId).toBe(publicationA);
    expect(document.querySelector('#knowledge-publication')?.textContent).not.toContain(
      'Private saved resolver fallback',
    );
    expect(source.calls).toHaveLength(0);
    await view.click(view.button(m.knowledge_publication_confirm({}, en)));
    expect(source.calls).toHaveLength(1);
    expect(source.calls[0]).toMatchObject({ expectedPublicationId: publicationA, previewSha256 });
  } finally {
    await page.close();
  }
});

test('withdrawal retains its current-publication review when public preview admission is denied', async () => {
  const page = await harness();
  const source = fixture(undefined, async () => {
    throw new Error('Withdrawal does not read a public preview');
  });
  source.change({ publicationId: publicationA });
  try {
    const view = await page.mount(address, source.operations, { ...access, publicationPreview: 'denied' });
    await view.findInput('Document title');
    expect(view.button(m.knowledge_publication_review({}, en)).disabled).toBe(true);
    await view.click(view.button(m.knowledge_publication_withdraw_review({}, en)));
    await view.click(view.button(m.knowledge_publication_confirm_withdraw({}, en)));
    expect(source.calls).toHaveLength(1);
    expect(source.calls[0]).toMatchObject({ expectedPublicationId: publicationA, revisionId: null });
    expect(source.calls[0]).not.toHaveProperty('previewSha256');
  } finally {
    await page.close();
  }
});

test('publication conflict retains draft, requires reread and fresh review with the new publication identity', async () => {
  const page = await harness();
  const source = fixture(async () => ({ state: 'conflict', status: 412 }));
  try {
    const view = await page.mount(address, source.operations);
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Keep my unsaved draft');
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    await view.click(view.button(m.knowledge_publication_confirm({}, en)));
    await view.findText(m.knowledge_publication_conflict({}, en));
    expect(view.button(m.knowledge_publication_review({}, en)).disabled).toBe(true);
    source.change({ publicationId: publicationA });
    await view.click(view.button(m.knowledge_publication_reread({}, en)));
    expect(title.value).toBe('Keep my unsaved draft');
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    await view.click(view.button(m.knowledge_publication_confirm({}, en)));
    expect(source.calls[1]!.expectedPublicationId).toBe(publicationA);
    expect(source.calls[1]!.idempotencyKey).not.toBe(source.calls[0]!.idempotencyKey);
  } finally {
    await page.close();
  }
});

test('a matching newer private read never settles uncertainty; replay preserves operands, key and captured credential', async () => {
  const page = await harness();
  let attempt = 0;
  const source = fixture(async (intent) =>
    ++attempt === 1
      ? { state: 'uncertain' }
      : {
          state: 'acknowledged',
          receipt: { documentId: knowledgeDocumentId, publicationId: publicationA, revisionId: intent.revisionId },
        },
  );
  try {
    const view = await page.mount(address, source.operations);
    await view.findInput('Document title');
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    await view.click(view.button(m.knowledge_publication_confirm({}, en)));
    await view.findText(m.knowledge_publication_uncertain({}, en));
    source.change({ publicationId: publicationA });
    await view.click(view.button(m.knowledge_publication_reread({}, en)));
    view.expectNoLink(exact(knowledgeRevisionId));
    view.expectText(m.knowledge_publication_uncertain({}, en));
    expect(view.button(m.knowledge_publication_review({}, en)).disabled).toBe(true);
    await view.click(view.button(m.knowledge_publication_replay({}, en)));
    await view.findText(m.knowledge_publication_acknowledged({}, en));
    expect(source.calls[1]).toBe(source.calls[0]);
    expect(source.calls[1]!.binding.credential).toBe(`${credential}-1`);
    expect(Object.isFrozen(source.calls[0])).toBe(true);
    view.expectLink(exact(knowledgeRevisionId));
  } finally {
    await page.close();
  }
});

test('a changed saved observation retires confirmation without altering the editor draft', async () => {
  const page = await harness();
  const source = fixture();
  try {
    const view = await page.mount(address, source.operations);
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Retain this unsaved draft');
    await view.click(view.button(m.knowledge_publication_review({}, en)));
    source.change({ publicationId: publicationA });
    await view.click(view.button(m.knowledge_publication_reread({}, en)));
    expect(document.body.textContent).not.toContain(m.knowledge_publication_confirm({}, en));
    expect(title.value).toBe('Retain this unsaved draft');
    expect(source.calls).toHaveLength(0);
  } finally {
    await page.close();
  }
});

test('each session, CSRF, exposure, locale, source and address replacement fences late publication acknowledgements', async () => {
  for (const replacement of ['viewer', 'csrf', 'exposure', 'locale', 'source', 'address', 'signed-out'] as const) {
    const page = await harness();
    let resolve!: (value: KnowledgePublicationResult) => void;
    const pending = new Promise<KnowledgePublicationResult>((yes) => {
      resolve = yes;
    });
    const source = fixture(() => pending);
    try {
      const view = await page.mount(address, source.operations);
      await view.findInput('Document title');
      await view.click(view.button(m.knowledge_publication_review({}, en)));
      await view.click(view.button(m.knowledge_publication_confirm({}, en)));
      const nextAccess =
        replacement === 'viewer'
          ? { ...access, viewer: publicationB }
          : replacement === 'csrf'
            ? { ...access, csrfToken: 'rotated' }
            : replacement === 'exposure'
              ? { ...access, owner: 'new-exposure', publication: 'denied' as const }
              : replacement === 'signed-out'
                ? { state: 'signed-out' as const }
                : access;
      await page.replace(
        replacement === 'address' ? { ...address, documentId: publicationB } : address,
        replacement === 'source' ? fixture().operations : source.operations,
        nextAccess,
        replacement === 'locale' ? 'fr' : 'en',
      );
      resolve({
        state: 'acknowledged',
        receipt: { documentId: knowledgeDocumentId, publicationId: publicationA, revisionId: knowledgeRevisionId },
      });
      await page.flush();
      expect(document.querySelectorAll('a[href*="revisionId="]')).toHaveLength(0);
    } finally {
      await page.close();
    }
  }
});

async function harness() {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/knowledge/new', width: 390, height: 844 });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLFormElement: window.HTMLFormElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    matchMedia: window.matchMedia.bind(window),
    scrollTo: window.scrollTo.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(
    [...Object.keys(globals)].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } =
    await import('@tanstack/react-router');
  const { sessionQuery } = await import('../src/session/query');
  const { KnowledgePrivateAccessEntry } = await import('../src/knowledge/private-page');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: window.document });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: viewer, csrfToken });
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  type Entry = {
    address: KnowledgePrivatePageAddress;
    operations: KnowledgePrivateOperations;
    access: KnowledgePrivatePageAccess;
    locale: string;
  };
  let entry: Entry = {
    address: { kind: 'resume', notebookId, documentId: knowledgeDocumentId },
    operations: {
      selectPublication: async () => ({ state: 'unavailable', status: 503 }),
      prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
      read: async () => ({ state: 'unavailable', status: 503 }),
      createNotebook: async () => ({ state: 'unavailable', status: 503 }),
      listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
      readOutline: async () => ({ state: 'unavailable', status: 503 }),
      createDocument: async () => ({ state: 'unavailable', status: 503 }),
      revise: async () => ({ state: 'unavailable', status: 503 }),
    },
    access,
    locale: 'en',
  };
  let setEntry!: (value: Entry) => void;
  let router: ReturnType<typeof createRouter>;
  function Visit() {
    const [current, update] = useState(entry);
    setEntry = update;
    return (
      <KnowledgePrivateAccessEntry
        address={current.address}
        access={current.access}
        locale={current.locale}
        operations={current.operations}
      />
    );
  }
  const rootRoute = createRootRoute({ component: Outlet });
  const visitRoute = createRoute({ getParentRoute: () => rootRoute, path: '/knowledge/new', component: Visit });
  router = createRouter({
    routeTree: rootRoute.addChildren([visitRoute]),
    history: createMemoryHistory({ initialEntries: ['/knowledge/new'] }),
  });

  const render = async (
    address: KnowledgePrivatePageAddress,
    operations: KnowledgePrivateOperations,
    nextAccess: KnowledgePrivatePageAccess = access,
    locale = 'en',
  ) => {
    entry = { address, operations, access: nextAccess, locale };
    const { setLocale } = await import('../src/paraglide/runtime.js');
    setLocale(locale as never, { reload: false });
    if (setEntry) await act(async () => setEntry(entry));
    else
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <RouterProvider router={router} />
          </QueryClientProvider>,
        ),
      );
    return api();
  };
  function api() {
    const findText = async (text: string) => {
      for (let attempt = 0; attempt < 120; attempt++) {
        if (document.body.textContent?.includes(text)) return;
        await act(async () => new Promise((resolve) => window.setTimeout(resolve, 5)));
      }
      throw new Error(`Text not found: ${text}`);
    };
    const button = (label: string) => {
      const found = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (node) => node.textContent?.trim() === label,
      );
      if (!found) throw new Error(`Button not found: ${label}`);
      return found;
    };
    return {
      findText,
      button,
      click: (node: HTMLElement) => act(async () => user.click(node)),
      activate: (node: HTMLElement) =>
        act(async () => {
          node.focus();
          await user.keyboard('{Enter}');
        }),
      findInput: async (label: string) => {
        await findText(label);
        const found = [...document.querySelectorAll<HTMLInputElement>('input')].find(
          (node) => node.labels?.[0]?.textContent?.trim() === label,
        );
        if (!found) throw new Error(`Input not found: ${label}`);
        return found;
      },
      setInput: (node: HTMLInputElement, value: string) =>
        act(async () => {
          await user.clear(node);
          await user.type(node, value);
        }),
      expectText: (text: string) => expect(document.body.textContent).toContain(text),
      expectMissingText: (text: string) => expect(document.body.textContent).not.toContain(text),
      expectValue: (label: string, value: string) => {
        const term = [...document.querySelectorAll('dt')].find((node) => node.textContent === label);
        expect(term?.nextElementSibling?.textContent).toBe(value);
      },
      expectNoLink: (href: string) =>
        expect([...document.querySelectorAll('a')].some((node) => node.getAttribute('href') === href)).toBe(false),
      expectLink: (href: string) =>
        expect([...document.querySelectorAll('a')].some((node) => node.getAttribute('href') === href)).toBe(true),
    };
  }
  return {
    mount: render,
    replace: render,
    flush: () => act(async () => new Promise((resolve) => window.setTimeout(resolve, 0))),
    cachedValues: () =>
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    close: async () => {
      await act(async () => root.unmount());
      client.clear();
      window.happyDOM.abort();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

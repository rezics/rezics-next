import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { afterAll, expect, mock, test } from 'bun:test';
import { useState } from 'react';
import { installPostReadingDom } from './post-reading-dom';
import * as start from '../.storybook/react-start';
import {
  knowledgeBody,
  knowledgeDocumentId,
  knowledgeRevisionId,
  knowledgeSubjectId,
} from '../src/stories/content/knowledge/knowledge-document-fixtures';
import type { KnowledgePrivateHead } from '../src/knowledge/private-knowledge';
import type {
  KnowledgePrivateOperations,
  KnowledgePrivatePageAccess,
  KnowledgePrivatePageAddress,
} from '../src/knowledge/private-page';
import type { KnowledgeOutlinePage, KnowledgeOwnedNotebook } from '../src/knowledge/navigation.ts';
import { m } from '../src/paraglide/messages.js';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const dom = installPostReadingDom();
const originalScrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', {
  configurable: true,
  value: dom.window.scrollTo.bind(dom.window),
});
afterAll(async () => {
  if (originalScrollTo) Object.defineProperty(globalThis, 'scrollTo', originalScrollTo);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
  await dom.restore();
  mock.restore();
});

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const notebookSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000044';
const parentPlacementId = '0192f3a0-6c1e-7b2a-9d4e-000000000015';
const placementId = '0192f3a0-6c1e-7b2a-9d4e-000000000014';
const structureRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const nextStructureRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000016';
const savedRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const csrfToken = 'private-authoring-session';
const credential = 'private-authoring-credential';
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

const ownedNotebook: KnowledgeOwnedNotebook = {
  notebookId,
  subjectId: notebookSubjectId,
  title: 'Owned field notebook',
  structureRevisionId,
  createdAt: '2026-11-13T12:00:00.000Z',
};

function rootOutline(structure = structureRevisionId): KnowledgeOutlinePage {
  return {
    notebookId,
    structureRevisionId: structure,
    parentPlacementId: null,
    placements: [
      {
        placementId: parentPlacementId,
        documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
        parentPlacementId: null,
        position: '0',
        title: 'Character arc',
      },
    ],
    next: null,
  };
}

function nestedOutline(structure = structureRevisionId): KnowledgeOutlinePage {
  return {
    notebookId,
    structureRevisionId: structure,
    parentPlacementId,
    placements: [],
    next: null,
  };
}

function savedHead(title = 'Saved inspiration'): KnowledgePrivateHead {
  return {
    accountId: viewer,
    notebookId,
    documentId: knowledgeDocumentId,
    revisionId: knowledgeRevisionId,
    publicationId: null,
    title,
    language: 'en',
    licence: 'LicenseRef-rezics-terms',
    subjectIds: [notebookSubjectId],
    body: knowledgeBody(title),
  };
}

function acknowledgedReceipt(structure = nextStructureRevisionId) {
  return {
    state: 'acknowledged' as const,
    receipt: {
      notebookId,
      documentId: knowledgeDocumentId,
      placementId,
      revisionId: savedRevisionId,
      structureRevisionId: structure,
    },
  };
}

test('existing notebook root creation uses the inventory row subject and observed outline', async () => {
  const page = await harness();
  const outlines: Array<{ notebookId: string; parentPlacementId: string | null; cursor: string | null }> = [];
  const documents: Array<Parameters<KnowledgePrivateOperations['createDocument']>[0]> = [];
  const operations = baseOperations({
    listNotebooks: async (cursor) => {
      expect(cursor).toBeNull();
      return { state: 'ready', page: { notebooks: [ownedNotebook], next: 'later' } };
    },
    readOutline: async (input) => {
      outlines.push(structuredClone(input));
      return { state: 'ready', page: rootOutline() };
    },
    createDocument: async (intent) => {
      documents.push(structuredClone(intent));
      return acknowledgedReceipt();
    },
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: savedHead() }),
  });
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, operations);
    await view.click(view.button('Existing notebook'));
    await view.findText('Owned field notebook');
    await view.click(view.button('Use this notebook'));
    await view.findText('Character arc');
    await view.click(view.button('Place the new document here'));
    await view.findText('Notebook root');
    await view.click(view.button('Inspiration'));
    await view.click(view.button('Create document'));
    await view.findText('Saved inspiration');
    view.expectText('Current private version');
    expect(outlines).toEqual([{ notebookId, parentPlacementId: null, cursor: null }]);
    expect(documents).toHaveLength(1);
    expect(documents[0]).toMatchObject({
      notebookId,
      structureRevisionId,
      parentPlacementId: null,
      subjectId: notebookSubjectId,
      title: 'Inspiration',
    });
    expect(documents[0]!.subjectId).not.toBe(knowledgeSubjectId);
  } finally {
    await page.close();
  }
});

test('a top-level note takes its topic and structure from the opened notebook and refuses another outline', async () => {
  const page = await harness();
  const documents: Array<Parameters<KnowledgePrivateOperations['createDocument']>[0]> = [];
  let mismatch = true;
  const operations = baseOperations({
    readNotebook: async () => ({
      state: 'ready',
      metadata: {
        notebookId,
        subjectId: notebookSubjectId,
        title: ownedNotebook.title,
        unshared: true,
        metadataRevisionId: savedRevisionId,
      },
    }),
    readOutline: async () => ({
      state: 'ready',
      page: { ...rootOutline(), notebookId: mismatch ? knowledgeDocumentId : notebookId },
    }),
    createDocument: async (intent) => {
      documents.push(intent);
      return acknowledgedReceipt();
    },
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: savedHead() }),
  });
  try {
    const view = await page.mount({ kind: 'create', rootNotebookId: notebookId }, operations, {
      ...access,
      metadata: 'available',
      createNotebook: 'denied',
      listNotebooks: 'denied',
    });
    await view.findText(m.knowledge_private_unavailable());
    view.expectMissingText(ownedNotebook.title);
    mismatch = false;
    await view.click(view.button(m.knowledge_private_retry()));
    await view.findText(ownedNotebook.title);
    await view.click(view.button(m.knowledge_private_place_here()));
    await view.click(view.button(m.knowledge_private_create_document()));
    expect(documents).toHaveLength(1);
    expect(documents[0]).toMatchObject({
      notebookId,
      structureRevisionId,
      parentPlacementId: null,
      subjectId: notebookSubjectId,
    });
  } finally {
    await page.close();
  }
});

test('nested parent creation sends the chosen placement and the row subject', async () => {
  const page = await harness();
  const outlines: Array<{ parentPlacementId: string | null }> = [];
  const documents: Array<Parameters<KnowledgePrivateOperations['createDocument']>[0]> = [];
  const operations = baseOperations({
    listNotebooks: async () => ({ state: 'ready', page: { notebooks: [ownedNotebook], next: null } }),
    readOutline: async (input) => {
      outlines.push({ parentPlacementId: input.parentPlacementId });
      return {
        state: 'ready',
        page: input.parentPlacementId === null ? rootOutline() : nestedOutline(),
      };
    },
    createDocument: async (intent) => {
      documents.push(structuredClone(intent));
      return acknowledgedReceipt();
    },
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: savedHead('Saved scene') }),
  });
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, operations);
    await openExistingRoot(view);
    await view.click(view.button('Open this parent'));
    await view.findText('Return to previous destination');
    await view.click(view.button('Place the new document here'));
    await view.findText('Character arc');
    await view.click(view.button('Scene'));
    await view.click(view.button('Create document'));
    await view.findText('Saved scene');
    expect(outlines).toEqual([{ parentPlacementId: null }, { parentPlacementId }]);
    expect(documents[0]).toMatchObject({
      notebookId,
      parentPlacementId,
      subjectId: notebookSubjectId,
      title: 'Scene',
    });
  } finally {
    await page.close();
  }
});

test('structure conflict keeps the draft, rereads the destination and requires Place here again', async () => {
  const page = await harness();
  const documents: Array<Parameters<KnowledgePrivateOperations['createDocument']>[0]> = [];
  let outlineReads = 0;
  const operations = baseOperations({
    listNotebooks: async () => ({ state: 'ready', page: { notebooks: [ownedNotebook], next: null } }),
    readOutline: async () => {
      outlineReads += 1;
      return { state: 'ready', page: rootOutline(outlineReads === 1 ? structureRevisionId : nextStructureRevisionId) };
    },
    createDocument: async (intent) => {
      documents.push(structuredClone(intent));
      if (documents.length === 1) return { state: 'conflict', status: 412 };
      return acknowledgedReceipt();
    },
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: savedHead('Retained after conflict') }),
  });
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, operations);
    await openExistingRoot(view);
    await view.click(view.button('Place the new document here'));
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Retained after conflict');
    await view.click(view.button('Create document'));
    await view.findText(
      'The notebook structure changed. Your draft is retained. Review this destination again before creating.',
    );
    expect(title.value).toBe('Retained after conflict');
    expect(view.button('Create document').disabled).toBe(true);
    await view.findText('Place the new document here');
    await view.click(view.button('Place the new document here'));
    await view.findText(shortenIdentifier(nextStructureRevisionId));
    await view.click(view.button('Create document'));
    await view.findText('Retained after conflict');
    expect(documents).toHaveLength(2);
    expect(documents[0]!.structureRevisionId).toBe(structureRevisionId);
    expect(documents[1]!.structureRevisionId).toBe(nextStructureRevisionId);
    expect(documents[0]!.title).toBe('Retained after conflict');
    expect(documents[1]!.title).toBe('Retained after conflict');
    expect(documents[0]!.idempotencyKey).not.toBe(documents[1]!.idempotencyKey);
  } finally {
    await page.close();
  }
});

test('outline child creation refreshes only the selected parent and requires a new review after a conflict', async () => {
  const page = await harness();
  const parentDocumentId = rootOutline().placements[0]!.documentId;
  const documents: Array<Parameters<KnowledgePrivateOperations['createDocument']>[0]> = [];
  let reads = 0;
  const operations = baseOperations({
    prepare: async () => {
      throw new Error('A child visit must prepare from the exact owner read');
    },
    read: async (address) => {
      if (address.documentId !== parentDocumentId)
        return { state: 'ready', viewer, csrfToken, credential, head: savedHead() };
      reads += 1;
      expect(address.notebookId).toBe(notebookId);
      return {
        state: 'ready',
        viewer,
        csrfToken,
        credential,
        head: {
          ...savedHead('Current parent'),
          documentId: parentDocumentId,
          subjectIds: [knowledgeSubjectId],
          placement: {
            notebookSubjectId,
            notebookTitle: ownedNotebook.title,
            structureRevisionId: reads === 1 ? structureRevisionId : nextStructureRevisionId,
            placementId: parentPlacementId,
          },
        },
      };
    },
    createDocument: async (intent) => {
      documents.push(structuredClone(intent));
      return documents.length === 1 ? { state: 'conflict', status: 412 } : acknowledgedReceipt();
    },
  });
  try {
    const view = await page.mount(
      {
        kind: 'create',
        child: { notebookId, parentDocumentId, parentPlacementId, structureRevisionId },
      },
      operations,
    );
    await view.findText('Current parent');
    expect(view.button('Create document').disabled).toBe(true);
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Exact child note');
    await view.click(view.button('Place the new document here'));
    await view.click(view.button('Create document'));
    await view.findText(m.knowledge_private_structure_changed());
    expect(title.value).toBe('Exact child note');
    expect(view.button('Create document').disabled).toBe(true);
    await view.findText(shortenIdentifier(nextStructureRevisionId));
    expect(reads).toBe(2);
    expect(documents).toHaveLength(1);
    expect(view.button('Create document').disabled).toBe(true);
    await view.click(view.button('Place the new document here'));
    await view.click(view.button('Create document'));
    expect(documents).toHaveLength(2);
    expect(
      documents.map(({ notebookId, parentPlacementId, structureRevisionId, subjectId }) => ({
        notebookId,
        parentPlacementId,
        structureRevisionId,
        subjectId,
      })),
    ).toEqual([
      { notebookId, parentPlacementId, structureRevisionId, subjectId: notebookSubjectId },
      { notebookId, parentPlacementId, structureRevisionId: nextStructureRevisionId, subjectId: notebookSubjectId },
    ]);
    expect(documents[1]!.title).toBe('Exact child note');
  } finally {
    await page.close();
  }
});

test('a same-path child destination cannot discard a private draft without confirmation', async () => {
  const page = await harness();
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, baseOperations({}));
    const input = await view.findInput('Notebook title');
    await view.setInput(input, 'Keep this private draft');
    await view.navigate({
      notebookId,
      parentDocumentId: rootOutline().placements[0]!.documentId,
      parentPlacementId,
      structureRevisionId,
    });
    await view.findText('Changes not saved in this browser will be lost when you leave.');
    await view.click(view.button('Stay'));
    expect(input.value).toBe('Keep this private draft');
    expect(view.search()).toEqual({});
  } finally {
    await page.close();
  }
});

test('uncertain existing-notebook creation retries the original key, credential and operands', async () => {
  const page = await harness();
  const documents: Array<Parameters<KnowledgePrivateOperations['createDocument']>[0]> = [];
  const operations = baseOperations({
    listNotebooks: async () => ({ state: 'ready', page: { notebooks: [ownedNotebook], next: null } }),
    readOutline: async () => ({ state: 'ready', page: rootOutline() }),
    createDocument: async (intent) => {
      documents.push(structuredClone(intent));
      if (documents.length === 1) return { state: 'uncertain' };
      return acknowledgedReceipt();
    },
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: savedHead() }),
  });
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, operations);
    await openExistingRoot(view);
    await view.click(view.button('Place the new document here'));
    await view.click(view.button('Create document'));
    await view.findText('The result is unknown. Retry this same action.');
    await view.click(view.button('Retry this same action'));
    await view.findText('Saved inspiration');
    expect(documents).toHaveLength(2);
    expect(documents[0]).toEqual(documents[1]);
    expect(documents[0]!.binding.credential).toBe(credential);
    expect(documents[0]!.parentPlacementId).toBeNull();
  } finally {
    await page.close();
  }
});

test('new-notebook creation remains the default after leaving an existing placement', async () => {
  const page = await harness();
  const chapter = `/en/books/${notebookId}/read?view=chapter&release=${structureRevisionId}&occurrence=${placementId}&bodyPost=${knowledgeDocumentId}&bodyRevision=${knowledgeRevisionId}&bodySha256=${'a'.repeat(64)}`;
  const { chapterSource } = await import('../src/knowledge/chapter-source');
  const { pastedChapter } = await import('../src/books/reader/address');
  const origin = dom.window.location.origin;
  expect(pastedChapter(origin + chapter, origin)).toBe(chapter);
  expect(pastedChapter('https://elsewhere.invalid' + chapter, origin)).toBeUndefined();
  expect(pastedChapter(origin + chapter + '#bookmark', origin)).toBeUndefined();
  expect(chapterSource(chapter + '&returnCursor=private')).toBeUndefined();
  expect(chapterSource(chapter + '#bookmark')).toBeUndefined();
  expect(chapterSource('https://example.org' + chapter)).toBeUndefined();
  const operations = baseOperations({
    listNotebooks: async () => ({ state: 'ready', page: { notebooks: [ownedNotebook], next: null } }),
    createNotebook: async (intent) => {
      expect(intent.subjectId).toBe(knowledgeSubjectId);
      return { state: 'acknowledged', receipt: { notebookId, structureRevisionId } };
    },
    createDocument: async (intent) => {
      expect(intent.parentPlacementId).toBeNull();
      expect(intent.references).toEqual([]);
      expect(intent.body.doc.content?.at(-1)?.content?.[0]?.marks?.[0]?.attrs?.href).toBe(
        dom.window.location.origin + chapter,
      );
      expect(intent.subjectId).toBe(knowledgeSubjectId);
      return acknowledgedReceipt();
    },
    read: async () => ({
      state: 'ready',
      viewer,
      csrfToken,
      credential,
      head: { ...savedHead('New notebook note'), subjectIds: [knowledgeSubjectId] },
    }),
  });
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId, chapter }, operations);
    await view.click(view.button('Existing notebook'));
    await view.click(view.button('Use this notebook'));
    await view.click(view.button('New notebook'));
    view.expectMissingText('Owned field notebook');
    await view.click(view.button('Create notebook'));
    await view.findText(m.knowledge_private_notebook_acknowledged());
    expect(view.button(m.knowledge_chapter_insert()).disabled).toBe(false);
    await view.click(view.button(m.knowledge_chapter_insert()));
    expect(view.button(m.knowledge_chapter_insert()).disabled).toBe(true);
    expect(view.button('Scene').disabled).toBe(true);
    await view.click(view.button('Create document'));
    await view.findText('New notebook note');
  } finally {
    await page.close();
  }
});

test('the notebook title becomes editable on the admitted visit and is submitted from that visit', async () => {
  const page = await harness();
  const address = { kind: 'create', subjectId: knowledgeSubjectId } as const;
  const operations = baseOperations({
    createNotebook: async (intent) => {
      expect(intent.title).toBe('Private Character notebook');
      expect(intent.subjectId).toBe(knowledgeSubjectId);
      return { state: 'acknowledged', receipt: { notebookId, structureRevisionId } };
    },
  });
  try {
    const pending = await page.mount(address, operations, { ...access, createNotebook: 'unknown' });
    const pendingTitle = await pending.findInput('Notebook title');
    expect(pendingTitle.disabled).toBe(true);
    expect(pending.button('Create notebook').disabled).toBe(true);

    const ready = await page.mount(address, operations);
    const title = await ready.findInput('Notebook title');
    expect(pendingTitle.isConnected).toBe(false);
    expect(title.disabled).toBe(false);
    await ready.setInput(title, 'Private Character notebook');
    await ready.click(ready.button('Create notebook'));
    await ready.findText(m.knowledge_private_notebook_acknowledged());
  } finally {
    await page.close();
  }
});

async function openExistingRoot(view: Awaited<ReturnType<Awaited<ReturnType<typeof harness>>['mount']>>) {
  await view.click(view.button('Existing notebook'));
  await view.click(view.button('Use this notebook'));
}

function baseOperations(overrides: Partial<KnowledgePrivateOperations>): KnowledgePrivateOperations {
  return {
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({ state: 'unavailable', status: 503 }),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async () => ({ state: 'unavailable', status: 503 }),
    ...overrides,
  };
}

async function harness() {
  const { window } = dom;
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
    access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }>;
    locale: string;
  };
  let entry: Entry = {
    address: { kind: 'create', subjectId: knowledgeSubjectId },
    operations: baseOperations({}),
    access,
    locale: 'en',
  };
  let setEntry!: (value: Entry) => void;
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
  const visitRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/knowledge/new',
    validateSearch: (search: Record<string, unknown>) => search,
    component: Visit,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([visitRoute]),
    history: createMemoryHistory({ initialEntries: ['/knowledge/new'] }),
  });

  const render = async (
    address: KnowledgePrivatePageAddress,
    operations: KnowledgePrivateOperations,
    nextAccess = access,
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
      navigate: (search: Record<string, string>) =>
        act(async () => {
          router.history.push(`/knowledge/new?${new URLSearchParams(search)}`);
        }),
      search: () => router.state.location.search,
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
    };
  }
  return {
    mount: render,
    close: async () => {
      await act(async () => root.unmount());
      client.clear();
      host.remove();
    },
  };
}

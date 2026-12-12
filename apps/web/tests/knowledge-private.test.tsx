import { afterAll, expect, mock, test } from 'bun:test';
import { installPostReadingDom } from './post-reading-dom';
import { harness } from './knowledge-history-harness';
import * as start from '../.storybook/react-start';
import {
  knowledgeBody,
  knowledgeDocumentId,
  knowledgeRevisionId,
  knowledgeSubjectId,
} from '../src/stories/content/knowledge/knowledge-document-fixtures';
import type { KnowledgePrivateHead } from '../src/knowledge/private-knowledge';
import { m } from '../src/paraglide/messages.js';
import type { KnowledgeLifecycleRead } from '../src/knowledge/lifecycle';
import type {
  KnowledgePrivateOperations,
  KnowledgePrivatePageAccess,
  KnowledgePrivatePageAddress,
} from '../src/knowledge/private-page';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

// Router and dialog modules capture browser availability during the file preload.
const dom = installPostReadingDom();
const { within } = await import('@testing-library/dom');
afterAll(async () => {
  await dom.restore();
  mock.restore();
});

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const nextRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const savedRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const otherDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const csrfToken = 'private-story-session';
const credential = 'private-story-credential';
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

function head(
  documentId = knowledgeDocumentId,
  revisionId = knowledgeRevisionId,
  title = 'A private field note',
): KnowledgePrivateHead {
  return {
    accountId: viewer,
    notebookId,
    documentId,
    revisionId,
    publicationId: null,
    title,
    language: 'en',
    licence: 'LicenseRef-rezics-terms',
    subjectIds: [knowledgeSubjectId],
    body: knowledgeBody('Private body from the exact current head.'),
  };
}

test('creation retains the acknowledged notebook, then retries only the frozen root document command', async () => {
  const page = await harness();
  const calls: Array<{ kind: string; input: unknown }> = [];
  let documentAttempt = 0;
  const operations: KnowledgePrivateOperations = {
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({ state: 'unavailable', status: 503 }),
    createNotebook: async (intent) => {
      calls.push({ kind: 'notebook', input: structuredClone(intent) });
      return { state: 'acknowledged', receipt: { notebookId, structureRevisionId: knowledgeRevisionId } };
    },
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async (intent) => {
      calls.push({ kind: 'document', input: structuredClone(intent) });
      if (documentAttempt++ === 0) return { state: 'unavailable', status: 503 };
      return {
        state: 'acknowledged',
        receipt: {
          notebookId,
          documentId: knowledgeDocumentId,
          placementId: savedRevisionId,
          revisionId: nextRevisionId,
          structureRevisionId: savedRevisionId,
        },
      };
    },
    revise: async () => ({ state: 'unavailable', status: 503 }),
  };
  try {
    const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, operations);
    await view.click(view.button(m.knowledge_private_create_notebook()));
    await view.findText(m.knowledge_private_notebook_acknowledged());
    await view.click(view.button(m.knowledge_private_create_document()));
    await view.findText(m.knowledge_private_unavailable());
    view.expectText(notebookId);
    expect(calls.filter(({ kind }) => kind === 'notebook')).toHaveLength(1);
    await view.click(view.button(m.knowledge_private_retry_exact()));
    await view.findText(m.knowledge_private_document_acknowledged());
    expect(calls.filter(({ kind }) => kind === 'notebook')).toHaveLength(1);
    const documentCalls = calls.filter(({ kind }) => kind === 'document');
    expect(documentCalls).toHaveLength(2);
    expect(documentCalls[0]!.input).toEqual(documentCalls[1]!.input);
    expect(documentCalls[0]!.input).toMatchObject({
      notebookId,
      structureRevisionId: knowledgeRevisionId,
      parentPlacementId: null,
      subjectId: knowledgeSubjectId,
    });
    view.expectLink('/en/knowledge/notebooks/' + notebookId + '/documents/' + knowledgeDocumentId);
  } finally {
    await page.close();
  }
});

test.each([false, true])(
  'creating a document reads its head only after the new lifecycle is active (retry %s)',
  async (retry) => {
    const page = await harness();
    const binding = { viewer, csrfToken, credential };
    const lifecycle = Promise.withResolvers<KnowledgeLifecycleRead>();
    const currentHead = head(knowledgeDocumentId, nextRevisionId);
    const readHead = Promise.withResolvers<Awaited<ReturnType<KnowledgePrivateOperations['read']>>>();
    const reads: string[] = [];
    const createDocument = mock<KnowledgePrivateOperations['createDocument']>(async () => ({
      state: 'acknowledged',
      receipt: {
        notebookId,
        documentId: knowledgeDocumentId,
        placementId: savedRevisionId,
        revisionId: nextRevisionId,
        structureRevisionId: savedRevisionId,
      },
    }));
    const unavailable = async () => ({ state: 'unavailable' as const, status: 503 });
    const operations: KnowledgePrivateOperations = {
      lifecycle: {
        read: async () => {
          reads.push('lifecycle');
          if (retry && reads.length === 1) return unavailable();
          return lifecycle.promise;
        },
        change: unavailable,
      },
      prepare: async () => ({ state: 'ready', ...binding }),
      read: async () => {
        reads.push('head');
        return readHead.promise;
      },
      createNotebook: async () => ({
        state: 'acknowledged',
        receipt: { notebookId, structureRevisionId: knowledgeRevisionId },
      }),
      createDocument,
      selectPublication: unavailable,
      listNotebooks: unavailable,
      readOutline: unavailable,
      revise: unavailable,
    };
    try {
      const view = await page.mount({ kind: 'create', subjectId: knowledgeSubjectId }, operations, {
        ...access,
        lifecycleRead: 'available',
      });
      await view.click(view.button(m.knowledge_private_create_notebook()));
      await view.findText(m.knowledge_private_notebook_acknowledged());
      await view.click(view.button(m.knowledge_private_create_document()));
      await view.findText(m.knowledge_private_document_acknowledged());
      if (retry) {
        await view.findText(m.knowledge_lifecycle_unavailable());
        await view.click(view.button(m.knowledge_lifecycle_reread()));
      }
      const readsBeforeAdmission = [...reads];
      lifecycle.resolve({
        state: 'ready',
        binding,
        lifecycle: {
          notebookId,
          documentId: knowledgeDocumentId,
          structureRevisionId: savedRevisionId,
          generation: '0',
          state: 'active',
          restoreUntil: null,
          restoreProgress: null,
        },
      });
      await page.flush();
      readHead.resolve({ state: 'ready', ...binding, head: currentHead });
      await view.findText(m.knowledge_private_current_head());
      const expectedAdmission = retry ? ['lifecycle', 'lifecycle'] : ['lifecycle'];
      expect(readsBeforeAdmission).toEqual(expectedAdmission);
      expect(reads).toEqual([...expectedAdmission, 'head']);
      expect(createDocument).toHaveBeenCalledTimes(1);
      expect((await view.findInput(m.knowledge_private_document_title())).value).toBe(currentHead.title);
    } finally {
      await page.close();
    }
  },
);

test('conflict keeps the draft, explicit reread supplies the next CAS head, and uncertain retry is exact', async () => {
  const page = await harness();
  let readCount = 0;
  let reviseCount = 0;
  const revisions: Array<Parameters<KnowledgePrivateOperations['revise']>[0]> = [];
  const operations: KnowledgePrivateOperations = {
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => {
      readCount++;
      const current =
        readCount === 1
          ? head()
          : readCount === 2
            ? head(knowledgeDocumentId, nextRevisionId, 'Current server version')
            : head(knowledgeDocumentId, savedRevisionId, 'My retained draft');
      return { state: 'ready', viewer, csrfToken, credential, head: current };
    },
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async (intent) => {
      revisions.push(structuredClone(intent));
      if (reviseCount++ === 0) return { state: 'conflict', status: 412 };
      if (reviseCount === 2) return { state: 'uncertain' };
      return { state: 'acknowledged', receipt: { documentId: knowledgeDocumentId, revisionId: savedRevisionId } };
    },
  };
  try {
    const view = await page.mount({ kind: 'resume', notebookId, documentId: knowledgeDocumentId }, operations);
    const title = await view.findInput(m.knowledge_private_document_title());
    await view.setInput(title, 'My retained draft');
    await view.click(view.button(m.knowledge_private_save()));
    await view.findText(m.knowledge_private_conflict());
    expect(title.value).toBe('My retained draft');

    await view.click(view.button(m.knowledge_private_reread()));
    await view.findText(m.knowledge_private_review_current_head());
    view.expectText('Current server version');
    view.expectText('My retained draft');
    await view.click(view.button(m.knowledge_private_use_reviewed_head()));
    await view.click(view.button(m.knowledge_private_save()));
    await view.findText(m.knowledge_private_uncertain());
    expect(title.disabled).toBe(true);
    expect(view.button(m.knowledge_private_save()).disabled).toBe(true);
    await view.click(view.button(m.knowledge_private_retry_exact()));
    await view.findText(m.knowledge_private_saved_receipt());
    await view.findText(m.knowledge_private_readback_confirmed());

    expect(revisions).toHaveLength(3);
    expect(revisions[0]!.expectedHeadRevisionId).toBe(knowledgeRevisionId);
    expect(revisions[1]!.expectedHeadRevisionId).toBe(nextRevisionId);
    expect(revisions[1]).toEqual(revisions[2]);
    expect(revisions[1]!.title).toBe('My retained draft');
  } finally {
    await page.close();
  }
});

test('viewer, exposure, locale, source and exact-address replacement retire late private reads', async () => {
  const page = await harness();
  const pending = deferred<Awaited<ReturnType<KnowledgePrivateOperations['read']>>>();
  const first: KnowledgePrivateOperations = {
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => pending.promise,
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async () => ({ state: 'unavailable', status: 503 }),
  };
  const replacement: KnowledgePrivateOperations = {
    ...first,
    read: async () => ({
      state: 'ready',
      viewer,
      csrfToken,
      credential,
      head: head(otherDocumentId, nextRevisionId, 'Replacement current head'),
    }),
  };
  try {
    const originalAddress: KnowledgePrivatePageAddress = {
      kind: 'resume',
      notebookId,
      documentId: knowledgeDocumentId,
    };
    const nextAddress: KnowledgePrivatePageAddress = { kind: 'resume', notebookId, documentId: otherDocumentId };
    const view = await page.mount(originalAddress, first);
    await page.replace(nextAddress, replacement, { ...access, owner: 'session-2/exposure-3' }, 'fr');
    await view.findText('Replacement current head');
    pending.resolve({
      state: 'ready',
      viewer,
      csrfToken,
      credential,
      head: head(knowledgeDocumentId, knowledgeRevisionId, 'Late retired private head'),
    });
    await page.flush();
    view.expectMissingText('Late retired private head');
    view.expectText('Replacement current head');
    expect(JSON.stringify(page.cachedValues())).not.toContain('Private body from the exact current head.');
  } finally {
    await page.close();
  }
});

test('private outline lives in the main navigation while branches, retry and dirty departure retain one draft editor', async () => {
  const page = await harness(1, true);
  const requests: Array<Parameters<KnowledgePrivateOperations['readOutline']>[0]> = [];
  const pending = deferred<Awaited<ReturnType<KnowledgePrivateOperations['readOutline']>>>();
  let continuation = 0;
  const firstPlacement = nextRevisionId;
  const secondPlacement = savedRevisionId;
  const operations: KnowledgePrivateOperations = {
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: head() }),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    revise: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async (request) => {
      requests.push({ ...request });
      if (request.parentPlacementId === secondPlacement) return pending.promise;
      if (request.cursor && continuation++ === 0) return { state: 'unavailable', status: 503 };
      return {
        state: 'ready',
        page: {
          notebookId,
          structureRevisionId: knowledgeRevisionId,
          parentPlacementId: request.parentPlacementId,
          placements:
            request.parentPlacementId === null
              ? [
                  {
                    placementId: firstPlacement,
                    documentId: knowledgeDocumentId,
                    parentPlacementId: null,
                    position: '1',
                    title: 'Current draft document',
                  },
                  {
                    placementId: secondPlacement,
                    documentId: otherDocumentId,
                    parentPlacementId: null,
                    position: '2',
                    title: 'Other branch',
                  },
                ]
              : request.cursor
                ? [
                    {
                      placementId: otherDocumentId,
                      documentId: otherDocumentId,
                      parentPlacementId: firstPlacement,
                      position: '4',
                      title: 'Revealed child',
                    },
                  ]
                : [],
          next: request.parentPlacementId === firstPlacement && !request.cursor ? 'exact-child-cursor' : null,
        },
      };
    },
  };
  try {
    const address = { kind: 'resume', notebookId, documentId: knowledgeDocumentId } as const;
    const view = await page.mount(address, operations);
    const title = await view.findInput(m.knowledge_private_document_title());
    await view.setInput(title, 'Retain this unsaved draft');
    title.setSelectionRange(2, 9);
    const editor = document.querySelector('[contenteditable="true"]');
    expect(editor).not.toBeNull();
    const canvas = document.querySelector('[data-private-knowledge-visit]')!;
    expect(requests).toHaveLength(0);
    const returnLink = canvas.querySelector<HTMLAnchorElement>('header a');
    expect(returnLink?.getAttribute('href')).toBe('/knowledge/notebooks/' + notebookId);
    expect(canvas.querySelector('#knowledge-publication')?.closest('details')?.open).toBe(false);
    await view.activate(view.button(m.rw_knowledge_preview()));
    expect(canvas.querySelector('article h1')?.textContent).toBe('Retain this unsaved draft');
    expect(title.closest('[hidden]')).not.toBeNull();
    view.expectText(m.knowledge_workspace_unsaved());
    await view.activate(view.button(m.rw_knowledge_resume()));
    expect(title.closest('[hidden]')).toBeNull();
    expect(title.isConnected).toBe(true);
    expect(document.querySelector('[contenteditable="true"]')).toBe(editor);
    expect(requests).toHaveLength(0);
    const navigation = within(document.body).getByRole('navigation', { name: 'Main navigation' });
    const rail = within(navigation);
    expect(navigation.contains(view.button(m.knowledge_workspace_navigation_open()))).toBe(true);
    expect(canvas.querySelector('aside')).toBeNull();
    expect(canvas.querySelector('[data-shell-context-navigation]')).toBeNull();
    await view.click(view.button(m.knowledge_workspace_navigation_open()));
    const children = (title: string) =>
      rail.getByRole('button', { name: `${m.knowledge_navigation_children()}: ${title}` });
    await view.click(children('Current draft document'));
    await view.click(rail.getByRole('button', { name: m.knowledge_navigation_more() }));
    await view.click(rail.getByRole('button', { name: m.knowledge_navigation_retry() }));
    expect(requests.at(-1)).toEqual(requests.at(-2));
    expect(requests.at(-1)?.cursor).toBe('exact-child-cursor');
    view.expectText('Revealed child');
    const revealedRequests = requests.length;
    await view.click(view.button(m.knowledge_workspace_navigation_open()));
    await view.click(view.button(m.knowledge_workspace_navigation_open()));
    expect(requests).toHaveLength(revealedRequests);
    view.expectText('Revealed child');
    expect(document.querySelector('[contenteditable="true"]')).toBe(editor);
    expect(await view.findInput(m.knowledge_private_document_title())).toBe(title);
    expect(title.value).toBe('Retain this unsaved draft');
    expect([title.selectionStart, title.selectionEnd]).toEqual([2, 9]);
    await view.click(children('Other branch'));
    const other = rail.getByRole('link', { name: `${m.knowledge_navigation_open_document()}: Other branch` });
    expect(other.getAttribute('href')).toBe(`/knowledge/notebooks/${notebookId}/documents/${otherDocumentId}`);
    await view.click(other);
    await view.findText(m.thread_authoring_leave_unsaved());
    const prompt = within(document.body).getByRole('alertdialog', { name: m.thread_authoring_leave_title() });
    expect(prompt.textContent).toContain(m.thread_authoring_leave_unsaved());
    await view.click(within(prompt).getByRole('button', { name: m.thread_authoring_stay() }));
    expect(title.value).toBe('Retain this unsaved draft');
    expect(document.querySelector('[contenteditable="true"]')).toBe(editor);
    await page.replace(address, operations, { ...access, owner: 'replacement-account-exposure' });
    pending.resolve({
      state: 'ready',
      page: {
        notebookId,
        structureRevisionId: knowledgeRevisionId,
        parentPlacementId: secondPlacement,
        placements: [
          {
            placementId: otherDocumentId,
            documentId: otherDocumentId,
            parentPlacementId: secondPlacement,
            position: '1',
            title: 'Retired private child',
          },
        ],
        next: null,
      },
    });
    await page.flush();
    view.expectMissingText('Retired private child');
    expect(title.isConnected).toBe(false);
    expect((await view.findInput(m.knowledge_private_document_title())).value).toBe('A private field note');
    expect(document.querySelectorAll('[data-shell-context-navigation]')).toHaveLength(1);
    const before = requests.length;
    await page.replace(address, operations, { ...access, readOutline: 'denied' });
    await view.findInput(m.knowledge_private_document_title());
    expect(document.querySelector('[data-shell-context-navigation]')).toBeNull();
    expect(requests).toHaveLength(before);
    await page.replace(address, operations, {
      ...access,
      collaborationRole: 'reader',
      revise: 'denied',
      publication: 'denied',
      createDocument: 'denied',
    });
    await view.findText(m.knowledge_collaboration_read_only());
    view.expectMissingText(m.knowledge_workspace_only_you());
    view.expectMissingText(m.knowledge_private_save());
    view.expectMissingText(m.knowledge_workspace_tools());
    expect(document.querySelector('article')?.textContent).toContain('Private body from the exact current head.');
    expect(document.querySelector('[contenteditable="true"]')).toBeNull();
    await view.click(view.button(m.knowledge_workspace_navigation_open()));
    expect(navigation.querySelector('a[href^="/knowledge/new"]')).toBeNull();
    expect(navigation.querySelector('[role="combobox"]')).toBeNull();
  } finally {
    await page.close();
  }
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

import { expect, test } from 'bun:test';
import { controlledReadTimers } from './support/controlled-read-timers';
import { within } from '@testing-library/dom';
import { m } from '../src/paraglide/messages.js';
import { harness, access, viewer, csrfToken, credential } from './knowledge-history-harness';
import { knowledgeBody, knowledgeSubjectId } from '../src/stories/content/knowledge/knowledge-document-fixtures';
import type { KnowledgePrivateOperations } from '../src/knowledge/private-page';
import type { KnowledgeLifecycle, KnowledgeLifecycleIntent, KnowledgeLifecycleRead } from '../src/knowledge/lifecycle';

const address = {
  kind: 'resume' as const,
  notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000010',
  documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
};
const structureRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const admitted = {
  ...access,
  lifecycleRead: 'available' as const,
  trash: 'available' as const,
  restore: 'available' as const,
};
const binding = { viewer, csrfToken, credential };
const active: KnowledgeLifecycle = {
  notebookId: address.notebookId,
  documentId: address.documentId,
  structureRevisionId,
  generation: '0',
  state: 'active',
  restoreUntil: null,
  restoreProgress: null,
};
const trashed: KnowledgeLifecycle = {
  ...active,
  generation: '1',
  state: 'trashed',
  restoreUntil: '2099-12-01T00:00:00.000Z',
};
const head = {
  ...address,
  accountId: viewer,
  revisionId: structureRevisionId,
  publicationId: null,
  title: 'Current private document',
  language: 'en',
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [knowledgeSubjectId],
  body: knowledgeBody('Private text stays hidden in trash.'),
};

async function openDocumentActions(click: (control: HTMLElement) => PromiseLike<void>) {
  const summary = within(document.body).getByText(m.knowledge_workspace_tools(), { selector: 'summary' });
  const tools = summary.closest('details');
  if (!tools) throw new Error('Missing document actions disclosure');
  if (!tools.open) await click(summary);
  expect(tools.open).toBe(true);
  expect(within(tools).getByRole('button', { name: m.knowledge_lifecycle_trash() }).hasAttribute('disabled')).toBe(
    false,
  );
  return tools;
}

const ready = (lifecycle: KnowledgeLifecycle): KnowledgeLifecycleRead => ({ state: 'ready', lifecycle, binding });
function operations(lifecycle: NonNullable<KnowledgePrivateOperations['lifecycle']>): KnowledgePrivateOperations {
  return {
    lifecycle,
    prepare: async () => ({ state: 'ready', ...binding }),
    read: async () => ({ state: 'ready', ...binding, head }),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    revise: async () => ({ state: 'unavailable', status: 503 }),
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
  };
}

test('reload in trash reads metadata only; restore rereads lifecycle then private head before editing', async () => {
  const page = await harness();
  let value = trashed;
  const calls: string[] = [];
  const base = operations({
    read: async (routed, expected) => {
      calls.push('lifecycle');
      expect(routed).toMatchObject({ notebookId: address.notebookId, documentId: address.documentId });
      expect(expected).toEqual({ viewer, csrfToken });
      return ready(value);
    },
    change: async (intent) => {
      calls.push(intent.action);
      expect(intent).toMatchObject({
        action: 'restore',
        expectedGeneration: '1',
        expectedStructureRevisionId: structureRevisionId,
        binding,
      });
      value = { ...active, generation: '2' };
      return { state: 'acknowledged', receipt: { ...value, complete: true, reason: null } };
    },
  });
  let release!: (result: Awaited<ReturnType<KnowledgePrivateOperations['read']>>) => void;
  const ops: KnowledgePrivateOperations = {
    ...base,
    read: async () => {
      calls.push('head');
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  };
  try {
    const view = await page.mount(address, ops, admitted);
    await view.findText(m.knowledge_lifecycle_trashed());
    view.expectText(m.knowledge_lifecycle_window());
    view.expectMissingText(head.title);
    view.expectMissingText(m.knowledge_private_document_title());
    view.expectMissingText('Private text stays hidden in trash.');
    expect(calls).toEqual(['lifecycle']);
    await view.click(view.button(m.knowledge_lifecycle_restore()));
    await view.click(view.button(m.knowledge_lifecycle_restore_confirm()));
    await view.findText(m.knowledge_private_preparing());
    expect(calls).toEqual(['lifecycle', 'restore', 'lifecycle', 'head']);
    view.expectMissingText(m.knowledge_private_document_title());
    release({ state: 'ready', ...binding, head: { ...head, title: 'Restored authoritative head' } });
    await page.flush();
    expect((await view.findInput(m.knowledge_private_document_title())).value).toBe('Restored authoritative head');
    expect(page.cachedValues().some((item) => JSON.stringify(item)?.includes('Restored authoritative head'))).toBe(
      false,
    );
  } finally {
    await page.close();
  }
});

test('dirty draft prevents trash; review locks editing and an uncertain command retries the frozen intent', async () => {
  const page = await harness();
  let value = active;
  const intents: KnowledgeLifecycleIntent[] = [];
  const ops = operations({
    read: async () => ready(value),
    change: async (intent) => {
      intents.push(structuredClone(intent));
      if (intents.length === 1) return { state: 'uncertain' };
      value = trashed;
      return { state: 'acknowledged', receipt: { ...trashed, complete: true, reason: null } };
    },
  });
  try {
    const view = await page.mount(address, ops, admitted);
    const title = await view.findInput(m.knowledge_private_document_title());
    const tools = await openDocumentActions(view.click);
    await view.setInput(title, 'Unsaved title');
    expect(view.button(m.knowledge_lifecycle_trash()).disabled).toBe(true);
    await view.setInput(title, head.title);
    await view.click(view.button(m.knowledge_lifecycle_trash()));
    expect(intents).toHaveLength(0);
    expect(title.disabled).toBe(true);
    await view.click(view.button(m.knowledge_lifecycle_cancel()));
    expect(title.disabled).toBe(false);
    await view.click(view.button(m.knowledge_lifecycle_trash()));
    await view.click(view.button(m.knowledge_lifecycle_trash_confirm()));
    await view.findText(m.knowledge_lifecycle_uncertain());
    await view.click(tools.querySelector('summary')!);
    expect(tools.open).toBe(true);
    expect(title.disabled).toBe(true);
    await view.click(view.button(m.knowledge_private_retry_exact()));
    await view.findText(m.knowledge_lifecycle_trashed());
    expect(intents).toHaveLength(2);
    expect(intents[1]).toEqual(intents[0]);
    view.expectMissingText(m.knowledge_private_document_title());
    view.expectMissingText(m.knowledge_publication_heading());
  } finally {
    await page.close();
  }
});

test('structure conflict rereads native state before reviewing a new trash', async () => {
  const page = await harness();
  let value = active;
  const intents: KnowledgeLifecycleIntent[] = [];
  const ops = operations({
    read: async () => ready(value),
    change: async (intent) => {
      intents.push(intent);
      value = { ...active, generation: '3', structureRevisionId: viewer };
      return { state: 'conflict', status: 412 };
    },
  });
  try {
    const view = await page.mount(address, ops, admitted);
    await view.findInput(m.knowledge_private_document_title());
    await openDocumentActions(view.click);
    await view.click(view.button(m.knowledge_lifecycle_trash()));
    await view.click(view.button(m.knowledge_lifecycle_trash_confirm()));
    await view.findText(m.knowledge_lifecycle_conflict());
    await view.click(view.button(m.knowledge_lifecycle_trash()));
    await view.click(view.button(m.knowledge_lifecycle_trash_confirm()));
    expect(intents[1]).toMatchObject({ expectedGeneration: '3', expectedStructureRevisionId: viewer });
    expect(intents[1]!.idempotencyKey).not.toBe(intents[0]!.idempotencyKey);
  } finally {
    await page.close();
  }
});

test('expiry and denied restore never disclose the editor; replaced visits ignore late lifecycle responses', async () => {
  const page = await harness();
  let commands = 0;
  const ops = operations({
    read: async () => ready({ ...trashed, restoreUntil: '2000-01-01T00:00:00.000Z' }),
    change: async () => {
      commands++;
      return { state: 'denied', status: 403 };
    },
  });
  try {
    const view = await page.mount(address, ops, admitted);
    await view.findText(m.knowledge_lifecycle_expired());
    expect(view.button(m.knowledge_lifecycle_restore()).disabled).toBe(true);
    expect(commands).toBe(0);
    const current = operations({ ...ops.lifecycle!, read: async () => ready(trashed) });
    await page.replace(address, current, admitted);
    await view.findText(m.knowledge_lifecycle_trashed());
    await view.click(view.button(m.knowledge_lifecycle_restore()));
    await view.click(view.button(m.knowledge_lifecycle_restore_confirm()));
    await view.findText(m.knowledge_private_denied());
    view.expectMissingText(m.knowledge_lifecycle_restore());
    view.expectMissingText(head.title);
    let release!: (value: KnowledgeLifecycleRead) => void;
    const late = operations({
      ...ops.lifecycle!,
      read: async () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    await page.replace(address, late, admitted);
    await page.replace(address, current, { ...admitted, owner: 'replacement', viewer: structureRevisionId });
    release(ready(active));
    await page.flush();
    view.expectMissingText(m.knowledge_private_document_title());
    view.expectMissingText(head.title);
  } finally {
    await page.close();
  }
});

test('subtree restoration follows progress across reload and opens a fresh head without replay or publication', async () => {
  let page = await harness();
  const timers = controlledReadTimers(1_000, 2_000, 4_000, 8_000, 15_000);
  let value: KnowledgeLifecycle = active;
  let reads = 0;
  let heads = 0;
  let publications = 0;
  let unavailable = false;
  const intents: KnowledgeLifecycleIntent[] = [];
  const restoring = {
    ...trashed,
    generation: '2',
    restoreProgress: { processedDocuments: '64', pendingPlacements: '3' },
  };
  const base = operations({
    read: async () => {
      reads++;
      return unavailable ? { state: 'unavailable', status: 503 } : ready(value);
    },
    change: async (intent) => {
      intents.push(structuredClone(intent));
      if (intent.action === 'trash') {
        value = trashed;
        return { state: 'acknowledged', receipt: { ...value, complete: true, reason: null } };
      }
      value = restoring;
      if (intents.length === 2) return { state: 'uncertain' };
      return { state: 'acknowledged', receipt: { ...restoring, complete: false, reason: 'restoring' } };
    },
  });
  let release!: (result: Awaited<ReturnType<KnowledgePrivateOperations['read']>>) => void;
  const ops: KnowledgePrivateOperations = {
    ...base,
    read: async () => {
      heads++;
      if (heads === 1) return { state: 'ready', ...binding, head };
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    selectPublication: async () => {
      publications++;
      return { state: 'unavailable', status: 503 };
    },
  };
  try {
    let view = await page.mount(address, ops, admitted);
    await view.findInput(m.knowledge_private_document_title());
    await openDocumentActions(view.click);
    await view.click(view.button(m.knowledge_lifecycle_trash()));
    await view.click(view.button(m.knowledge_lifecycle_trash_confirm()));
    await view.findText(m.knowledge_lifecycle_trashed());
    view.expectMissingText(m.knowledge_private_document_title());
    view.expectMissingText(m.knowledge_publication_heading());
    await view.click(view.button(m.knowledge_lifecycle_restore()));
    await view.click(view.button(m.knowledge_lifecycle_restore_confirm()));
    await view.findText(m.knowledge_lifecycle_uncertain());
    await view.click(view.button(m.knowledge_private_retry_exact()));
    await view.findText(m.knowledge_lifecycle_restore_counts({ processed: '64', pending: '3' }));
    expect(intents[2]).toEqual(intents[1]);
    const result = within(document.body);
    expect(result.queryByRole('heading', { name: m.knowledge_lifecycle_restore(), level: 3 })).toBeNull();
    expect(result.queryByRole('button', { name: m.knowledge_lifecycle_restore(), hidden: true })).toBeNull();
    expect(result.queryByRole('button', { name: m.knowledge_private_retry_exact(), hidden: true })).toBeNull();
    expect(result.queryByRole('button', { name: m.knowledge_lifecycle_refresh() })).toBeNull();
    expect(result.queryByRole('button', { name: m.knowledge_lifecycle_reread() })).toBeNull();
    const before = reads;
    await page.flush();
    expect(reads).toBe(before);
    expect(heads).toBe(1);
    await page.close();
    expect(timers.timers.size).toBe(0);
    page = await harness();
    view = await page.mount(address, ops, admitted);
    await view.findText(m.knowledge_lifecycle_restoring());
    view.expectMissingText(m.knowledge_private_document_title());
    view.expectMissingText(m.knowledge_publication_heading());
    value = { ...restoring, restoreProgress: { processedDocuments: '9007199254740993', pendingPlacements: '1' } };
    await timers.fireNext();
    await view.findText(m.knowledge_lifecycle_restore_counts({ processed: '9007199254740993', pending: '1' }));
    expect(heads).toBe(1);
    unavailable = true;
    await timers.fireNext();
    await view.findText(m.knowledge_lifecycle_unavailable());
    view.expectMissingText(m.knowledge_private_document_title());
    view.expectMissingText(m.knowledge_lifecycle_restore());
    expect(heads).toBe(1);
    expect(timers.timers.size).toBe(0);
    unavailable = false;
    await view.click(view.button(m.knowledge_lifecycle_reread()));
    await view.findText(m.knowledge_lifecycle_restoring());
    for (let count = 0; count < 24; count++) await timers.fireNext();
    expect(timers.timers.size).toBe(0);
    expect(heads).toBe(1);
    await view.click(view.button(m.knowledge_lifecycle_refresh()));
    await view.findText(m.knowledge_lifecycle_restoring());
    value = { ...active, generation: '3' };
    await timers.fireNext();
    view.expectMissingText(m.knowledge_private_document_title());
    release({ state: 'ready', ...binding, head: { ...head, title: 'Fresh restored subtree' } });
    await page.flush();
    expect((await view.findInput(m.knowledge_private_document_title())).value).toBe('Fresh restored subtree');
    expect(heads).toBe(2);
    expect(intents).toHaveLength(3);
    expect(publications).toBe(0);
  } finally {
    timers.restore();
    await page.close();
  }
});

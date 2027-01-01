import { expect, test } from 'bun:test';
import { serializeDocument } from '@rezics/document';
import english from '../messages/en.json';
import { chooseSelect, selectOptions } from './support/select';
import { harness, viewer, csrfToken, credential, access } from './knowledge-history-harness';
import {
  knowledgeBody,
  knowledgeDocumentId as documentId,
  knowledgeRevisionId as revisionA,
  knowledgeSubjectId,
} from '../src/stories/content/knowledge/knowledge-document-fixtures';
import type { KnowledgePrivateOperations } from '../src/knowledge/private-page';
import type { KnowledgePrivateHead } from '../src/knowledge/private-knowledge';
import type { KnowledgeBacklinksRead, KnowledgeBacklinksRequest } from '../src/knowledge/backlinks-read';
import type {
  KnowledgeHistoryComparison,
  KnowledgeHistoryRead,
  KnowledgeHistoryCompareRead,
  KnowledgeHistoryRevision,
} from '../src/knowledge/history';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const revisionB = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const revisionC = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const address = { kind: 'resume' as const, notebookId, documentId };
function head(revisionId = revisionA, title = 'Saved opening'): KnowledgePrivateHead {
  return {
    accountId: viewer,
    notebookId,
    documentId,
    revisionId,
    title,
    language: 'en',
    licence: 'CC-BY-4.0',
    publicationId: null,
    subjectIds: [knowledgeSubjectId],
    body: knowledgeBody(title),
  };
}
function exact(revisionId: string): KnowledgeHistoryRevision {
  const saved = head(revisionId, `Exact saved ${revisionId}`);
  return { ...saved, source: serializeDocument(saved.body), sha256: 'a'.repeat(64), references: [], provenance: null };
}
function comparison(left = revisionA, right = revisionB): KnowledgeHistoryComparison {
  return { documentId, left: exact(left), right: exact(right) };
}

function savedTitle(id: string) {
  return id === revisionA ? 'The last crossing' : id === revisionB ? 'A change of plan' : 'The new ending';
}

function historySelect(side: 'left' | 'right') {
  const trigger = document.querySelector<HTMLButtonElement>(
    `#knowledge-revisions [role="combobox"][id$="-history-${side}"]`,
  );
  if (!trigger) throw new Error(`Missing ${side} revision selector`);
  return trigger;
}

async function chooseRevision(side: 'left' | 'right', revision: string) {
  const trigger = historySelect(side);
  const options = await selectOptions(trigger);
  const matches = options.filter((item) => item.textContent?.trim().startsWith(savedTitle(revision)));
  expect(matches).toHaveLength(1);
  await chooseSelect(trigger, matches[0]!.textContent!.trim());
  expect(trigger.textContent).toContain(savedTitle(revision));
}
function page(
  next: string | null = null,
  revisions = [revisionB, revisionA],
): Extract<KnowledgeHistoryRead, { state: 'ready' }> {
  return {
    state: 'ready',
    page: {
      documentId,
      revisions: revisions.map((revisionId) => ({
        revisionId,
        title: savedTitle(revisionId),
        language: 'en',
        licence: 'CC-BY-4.0',
        sha256: 'a'.repeat(64),
        savedBy: 'owner' as const,
        createdAt: '2026-11-01T12:00:00.000Z',
      })),
      next,
    },
  };
}
function operations(overrides: Partial<KnowledgePrivateOperations> = {}): KnowledgePrivateOperations {
  return {
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: head() }),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async () => ({ state: 'uncertain' }),
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    history: {
      read: async () => page(),
      compare: async (_address, pair) => ({
        state: 'ready',
        comparison: comparison(pair.leftRevisionId, pair.rightRevisionId),
      }),
    },
    ...overrides,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

const otherNotebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000018';
const citingDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000019';
const copyDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000020';
const backlinksAccess = { ...access, backlinks: 'available' as const };

function savedRevisionBacklinks(revisionId: string) {
  const button = document.querySelector<HTMLButtonElement>(
    `[role="dialog"] button[aria-expanded][aria-describedby$="-revision-title-${revisionId}"]`,
  );
  if (!button) throw new Error(`Backlinks control missing for ${revisionId}`);
  return button;
}

function backlinkAction(revisionId: string, label: string) {
  const panel = document.getElementById(savedRevisionBacklinks(revisionId).getAttribute('aria-controls')!);
  const action = [...(panel?.querySelectorAll('button') ?? [])].find((node) => node.textContent?.trim() === label);
  if (!action) throw new Error(`${label} missing for ${revisionId}`);
  return action;
}

function backlinkRows(title: string, next: string | null = null): KnowledgeBacklinksRead {
  return {
    state: 'ready',
    page: {
      items: [
        {
          documentId: citingDocumentId,
          revisionId: revisionA,
          title,
          sha256: 'c'.repeat(64),
          references: [{ referenceId: 'citing-saved', role: 'uses', sourceBlockId: 'passage' }],
          copiedFromTarget: false,
        },
        {
          documentId: copyDocumentId,
          revisionId: revisionC,
          title: 'Private copy of the original',
          sha256: 'd'.repeat(64),
          references: [],
          copiedFromTarget: true,
        },
      ],
      next,
    },
  };
}

test('history finds exact saved backlinks without editing the draft and browses one owned source notebook at a time', async () => {
  const mounted = await harness();
  const requests: KnowledgeBacklinksRequest[] = [];
  const notebookCursors: (string | null)[] = [];
  const next = 'sparse +/= backlinks';
  let retried = false;
  const ops = operations({
    backlinks: {
      read: async (observed, request, expected) => {
        expect(observed).toEqual({ notebookId, documentId });
        expect(expected).toEqual({ viewer, csrfToken });
        requests.push(request);
        if (request.sourceNotebookId === notebookId && request.cursor === null)
          return { state: 'ready', page: { items: [], next } };
        if (request.sourceNotebookId === notebookId && !retried) {
          retried = true;
          throw new TypeError('temporary transport failure');
        }
        if (request.cursor !== null && request.sourceNotebookId === otherNotebookId)
          return { state: 'stale', status: 409 };
        return request.sourceNotebookId === notebookId
          ? backlinkRows('Exact citing source')
          : backlinkRows('Cites from the other notebook', 'changed continuation');
      },
      readNotebooks: async (cursor, expected) => {
        expect(expected).toEqual({ viewer, csrfToken });
        notebookCursors.push(cursor);
        return {
          state: 'ready',
          page: {
            kind: 'owned',
            notebooks:
              cursor === null
                ? []
                : [
                    {
                      notebookId: otherNotebookId,
                      title: 'Second private notebook',
                      subjectId: knowledgeSubjectId,
                      structureRevisionId: revisionC,
                      createdAt: '2026-11-01T12:00:00.000Z',
                    },
                  ],
            next: cursor === null ? 'notebooks +/= more' : null,
          },
        };
      },
    },
  });
  try {
    const view = await mounted.mount(address, ops, backlinksAccess);
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Unpublished local edit');
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    expect({ requests, notebookCursors }).toEqual({ requests: [], notebookCursors: [] });
    await view.activate(savedRevisionBacklinks(revisionB));
    expect(requests).toEqual([]);
    await view.click(view.button('Find backlinks'));
    await view.findText('Backlinks are unavailable.');
    await view.click(view.button('Retry this page'));
    await view.findText('Exact citing source');
    view.expectText('Copied this revision');
    view.expectLink(`/knowledge/notebooks/${notebookId}/documents/${citingDocumentId}`);
    const first = { revisionId: revisionB, sha256: 'a'.repeat(64), sourceNotebookId: notebookId, cursor: null };
    expect(requests).toEqual([first, { ...first, cursor: next }, { ...first, cursor: next }]);

    await view.click(view.button('Choose another notebook'));
    await view.findText('Second private notebook');
    await view.click(view.button('Second private notebook'));
    view.expectMissingText('Exact citing source');
    expect(notebookCursors).toEqual([null, 'notebooks +/= more']);
    expect(requests).toHaveLength(3);
    await view.click(view.button('Find backlinks'));
    await view.findText('Cites from the other notebook');
    view.expectLink(`/knowledge/notebooks/${otherNotebookId}/documents/${citingDocumentId}`);
    await view.click(view.button('2'));
    await view.findText('Cites from the other notebook');
    view.expectMissingText('This backlink page has changed.');
    expect(requests.slice(3)).toEqual([
      { ...first, sourceNotebookId: otherNotebookId },
      { ...first, sourceNotebookId: otherNotebookId, cursor: 'changed continuation' },
      { ...first, sourceNotebookId: otherNotebookId },
    ]);
    await view.click(view.button('Return to draft'));
    expect(title.value).toBe('Unpublished local edit');
    view.expectMissingText('Cites from the other notebook');
    expect(JSON.stringify(mounted.cachedValues())).not.toContain('Cites from the other notebook');
  } finally {
    await mounted.close();
  }
});

test('saved backlinks accept late sibling results but discard requests from closed rows or a retired visit', async () => {
  const mounted = await harness();
  const first = deferred<KnowledgeBacklinksRead>();
  const second = deferred<KnowledgeBacklinksRead>();
  const more = deferred<KnowledgeBacklinksRead>();
  const requests: KnowledgeBacklinksRequest[] = [];
  const ops = operations({
    backlinks: {
      read: async (_address, request) => {
        requests.push(request);
        if (request.cursor === 'next sources') return more.promise;
        return request.revisionId === revisionB ? first.promise : second.promise;
      },
      readNotebooks: async () => ({ state: 'unavailable' }),
    },
  });
  try {
    const view = await mounted.mount(address, ops, backlinksAccess);
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    await view.click(savedRevisionBacklinks(revisionB));
    await view.activate(backlinkAction(revisionB, 'Find backlinks'));
    await view.click(savedRevisionBacklinks(revisionA));
    expect(requests).toHaveLength(1);
    const findSecond = backlinkAction(revisionA, 'Find backlinks');
    await view.activate(findSecond);
    first.resolve(backlinkRows('Source for the first revision', 'next sources'));
    await view.findText('Source for the first revision');
    expect(view.activeElement()).toBe(findSecond);
    await view.click(backlinkAction(revisionB, '2'));
    await view.activate(savedRevisionBacklinks(revisionB));
    view.expectMissingText('Source for the first revision');
    more.resolve(backlinkRows('Late row from the closed search'));
    await mounted.flush();
    view.expectMissingText('Late row from the closed search');
    expect(backlinkAction(revisionA, 'Find backlinks')).toBe(findSecond);
    await mounted.replace(address, ops, { ...backlinksAccess, owner: 'replaced-session', backlinks: 'denied' });
    second.resolve(backlinkRows('Late row from the former visit'));
    await mounted.flush();
    view.expectMissingText('Late row from the former visit');
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    view.expectMissingText('Backlinks');
    expect(requests.map(({ revisionId }) => revisionId)).toEqual([revisionB, revisionA, revisionB]);
  } finally {
    first.resolve({ state: 'retired' });
    second.resolve({ state: 'retired' });
    more.resolve({ state: 'retired' });
    await mounted.close();
  }
});

test('history crosses an empty position, retries the exact failure and retires a stale address once', async () => {
  const mount = await harness();
  const cursors: Array<string | null> = [];
  let attempt = 0;
  let compareCalls = 0;
  const ops = operations({
    history: {
      read: async (_address, cursor, binding) => {
        expect(binding).toEqual({ viewer, csrfToken });
        cursors.push(cursor);
        attempt++;
        if (attempt === 1) return page('opaque +/= cursor', []);
        if (attempt === 2) throw new TypeError('Failed to fetch');
        if (attempt === 3) return { state: 'stale', status: 409 };
        return page(null, []);
      },
      compare: async () => {
        compareCalls++;
        return { state: 'unavailable' };
      },
    },
  });
  try {
    const view = await mount.mount(address, ops);
    await view.findInput('Document title');
    expect(cursors).toEqual([]);
    await view.click(view.button('Open revision history'));
    await view.findText(english.knowledge_history_page_unavailable);
    expect(cursors).toEqual([null, 'opaque +/= cursor']);
    await view.click(view.button(english.knowledge_private_retry));
    await view.findText('No saved revisions are available on this page.');
    expect(cursors).toEqual([null, 'opaque +/= cursor', 'opaque +/= cursor', null]);
    expect(compareCalls).toBe(0);
    await view.activate(view.button('Return to draft'));
    expect(view.activeElement()).toBe(view.button('Open revision history'));
  } finally {
    await mount.close();
  }
});

test('skipped history positions cannot reappear as Next or spend a fifth read on an expired address', async () => {
  const mount = await harness();
  const cursors: Array<string | null> = [];
  const ops = operations({
    history: {
      read: async (_address, cursor) => {
        cursors.push(cursor);
        switch (cursors.length) {
          case 1:
            return page('a', []);
          case 2:
            return page('b', []);
          case 3:
            return page('a', [revisionB]);
          case 4:
            return page('c', []);
          case 5:
            return page('d', []);
          case 6:
            return page('e', []);
          case 7:
            return { state: 'stale', status: 409 };
          default:
            return page(null, [revisionC]);
        }
      },
      compare: async () => ({ state: 'unavailable' }),
    },
  });
  try {
    const view = await mount.mount(address, ops);
    await view.findInput('Document title');
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    expect(cursors).toEqual([null, 'a', 'b']);
    expect(view.queryButton('2')).toBeUndefined();
    view.expectMissingText(english.knowledge_history_window_edge);
    await view.click(view.button(english.settings_reload));
    await view.findText(english.knowledge_history_stale);
    expect(cursors.slice(3)).toEqual([null, 'c', 'd', 'e']);
    await view.click(view.button(english.knowledge_history_restart));
    await view.findText(savedTitle(revisionC));
    expect(cursors.slice(7)).toEqual([null]);
  } finally {
    await mount.close();
  }
});

test('Previous rereads exact cursors, retries a failed traversal and stops at the bounded window with explicit Restart', async () => {
  const mount = await harness();
  const cursors: Array<string | null> = [];
  let failPrevious = false;
  const ops = operations({
    history: {
      read: async (_address, cursor) => {
        cursors.push(cursor);
        if (failPrevious) {
          failPrevious = false;
          return { state: 'unavailable', status: 503 };
        }
        const index = cursor === null ? 0 : Number(cursor.slice(5));
        const result = page(`page-${index + 1}`);
        return {
          ...result,
          page: { ...result.page, revisions: [{ ...result.page.revisions[0]!, title: `Page ${index}` }] },
        };
      },
      compare: async () => ({ state: 'unavailable' }),
    },
  });
  try {
    const view = await mount.mount(address, ops);
    await view.findInput('Document title');
    await view.click(view.button('Open revision history'));
    await view.findText('Page 0');
    expect(view.queryButton('1')).toBeUndefined();
    for (let index = 1; index <= 22; index++) {
      await view.click(view.button(String(index + 1)));
      await view.findText(`Page ${index}`);
      view.expectMissingText(`Page ${index - 1}`);
    }
    failPrevious = true;
    await view.click(view.button('22'));
    await view.findText(english.knowledge_history_page_unavailable);
    view.expectMissingText('Page 22');
    await view.click(view.button(english.knowledge_private_retry));
    await view.findText('Page 21');
    expect(cursors.slice(-2)).toEqual(['page-21', 'page-21']);
    await view.click(view.button('23'));
    await view.findText('Page 22');
    const reads = cursors.length;
    await view.click(view.button('5'));
    await view.findText('Page 4');
    expect(cursors.slice(reads)).toEqual(['page-4']);
    expect(view.queryButton('4')).toBeUndefined();
    view.expectText('Earlier pages are outside this history window.');
    await view.click(view.button(english.library_collections_first_page));
    await view.findText('Page 0');
    expect(cursors.at(-1)).toBe(null);
    expect(view.queryButton('1')).toBeUndefined();
  } finally {
    await mount.close();
  }
});

test('comparison jumps use only the disclosed pair and distinguish shifts, reversed order and metadata', async () => {
  const mount = await harness();
  const left = knowledgeBody('Opening\nEarlier note\nUnmoved\nFirst scene\nSecond scene\nClosing');
  const right = structuredClone(left);
  const blocks = right.doc.content!;
  blocks[3]!.content = [{ type: 'text', text: 'A revised first scene' }];
  blocks.splice(3, 2, blocks[4]!, blocks[3]!);
  blocks.splice(1, 1);
  blocks.push(knowledgeBody('Later note').doc.content![0]!);
  const pairs: unknown[] = [];
  let pages = 0;
  const ops = operations({
    history: {
      read: async () => {
        pages++;
        return page(null, [revisionA, revisionB, revisionC]);
      },
      compare: async (_address, pair) => {
        pairs.push(pair);
        const otherBody = pair.rightRevisionId === revisionB ? right : left;
        return {
          state: 'ready',
          comparison: {
            documentId,
            left: { ...exact(revisionA), body: left, source: serializeDocument(left) },
            right: { ...exact(pair.rightRevisionId), body: otherBody, source: serializeDocument(otherBody) },
          },
        };
      },
    },
  });
  try {
    const view = await mount.mount(address, ops);
    const draft = await view.findInput('Document title');
    await view.setInput(draft, 'Retained while comparing');
    await view.click(view.button(english.knowledge_history_open));
    await view.findText(savedTitle(revisionB));
    await chooseRevision('left', revisionA);
    await chooseRevision('right', revisionB);
    await view.activate(view.button(english.knowledge_history_compare));
    await view.findText(english.rwkbblocks_first);
    const root = document.querySelector<HTMLElement>('[data-history-comparison]')!;
    const rows = [...root.querySelectorAll<HTMLElement>('[data-revision-block-id]')];
    expect(rows.map((row) => row.dataset.revisionBlockId)).toEqual([
      ...left.doc.content!.map((block) => block.attrs!.id),
      blocks.at(-1)!.attrs!.id,
    ]);
    expect(rows[2]!.textContent).toContain(english.knowledge_history_unchanged);
    expect(rows[2]!.textContent).not.toContain(english.rwkbblocks_order);
    const changes = [...root.querySelectorAll<HTMLElement>('h4[tabindex="-1"]')];
    expect(changes).toHaveLength(4);
    expect(changes[0]!.textContent).toContain(english.rwkbblocks_left_only);
    expect(changes[1]!.textContent).toContain(english.knowledge_history_changed);
    expect(changes[1]!.textContent).toContain(english.rwkbblocks_order);
    expect(changes[2]!.textContent).toContain(english.rwkbblocks_order);
    expect(changes[2]!.textContent).not.toContain(english.knowledge_history_changed);
    expect(changes[3]!.textContent).toContain(english.rwkbblocks_right_only);
    const first = view.button(english.rwkbblocks_first);
    await view.click(first);
    expect(view.activeElement()).not.toBe(changes[0]);
    await view.activate(first);
    for (const [index, change] of changes.entries()) {
      expect(view.activeElement()).toBe(change);
      await view.key('[Tab]');
      expect(view.activeElement()?.textContent).toBe(
        index === changes.length - 1 ? english.rwkbblocks_controls : english.rwkbblocks_next,
      );
      await view.key('[Enter]');
    }
    expect(view.activeElement()).toBe(first);
    expect(pairs).toEqual([{ leftRevisionId: revisionA, rightRevisionId: revisionB }]);
    expect(pages).toBe(1);
    expect(draft.value).toBe('Retained while comparing');
    await view.activate(view.button(english.knowledge_history_back));
    await chooseRevision('right', revisionC);
    await view.activate(view.button(english.knowledge_history_compare));
    await view.findText(english.rwkbblocks_match);
    view.expectMissingText(english.rwkbblocks_first);
    view.expectMissingText(english.rwkbblocks_next);
    view.expectText(`Exact saved ${revisionA}`);
    view.expectText(`Exact saved ${revisionC}`);
    expect(pairs).toEqual([
      { leftRevisionId: revisionA, rightRevisionId: revisionB },
      { leftRevisionId: revisionA, rightRevisionId: revisionC },
    ]);
    expect(pages).toBe(1);
  } finally {
    await mount.close();
  }
});

test('exact comparison return retains the draft and publication selection; uncertain save keeps its original intent', async () => {
  const mount = await harness();
  const pairs: unknown[] = [];
  const saves: unknown[] = [];
  let readCalls = 0;
  const cursors: Array<string | null> = [];
  let publicationCalls = 0;
  const ops = operations({
    read: async () => {
      readCalls++;
      return { state: 'ready', viewer, csrfToken, credential, head: head() };
    },
    preview: async () => {
      const { revisionId, title, language, licence, subjectIds, body } = head();
      return {
        state: 'ready',
        preview: {
          previewSha256: 'b'.repeat(64),
          document: {
            documentId,
            revisionId,
            title,
            language,
            licence,
            subjectIds,
            body,
            references: [],
            sourceSha256: 'a'.repeat(64),
            subjectId: knowledgeSubjectId,
          },
        },
      };
    },
    revise: async (intent) => {
      saves.push(intent);
      return { state: 'uncertain' };
    },
    selectPublication: async () => {
      publicationCalls++;
      return { state: 'unavailable' };
    },
    history: {
      read: async (_address, cursor) => {
        cursors.push(cursor);
        return cursor === null ? page('exact +/= older', [revisionB]) : page(null, [revisionA]);
      },
      compare: async (current, pair, binding) => {
        pairs.push({ current, pair, binding });
        if (pairs.length === 1) return { state: 'unavailable', status: 503 };
        return { state: 'ready', comparison: comparison(pair.leftRevisionId, pair.rightRevisionId) };
      },
    },
  });
  try {
    const view = await mount.mount(address, ops);
    const title = await view.findInput('Document title');
    await view.setInput(title, 'Retained local words');
    await view.click(view.button(english.knowledge_publication_review));
    await view.click(view.button('Save revision'));
    await view.findText(english.knowledge_private_save_unconfirmed);
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    await chooseRevision('left', revisionB);
    await view.click(view.button('2'));
    await view.findText(savedTitle(revisionA));
    expect(historySelect('left').textContent).toContain(savedTitle(revisionB));
    expect(document.querySelector('#knowledge-revisions ol')?.textContent).not.toContain(savedTitle(revisionB));
    await chooseRevision('right', revisionA);
    await view.click(view.button('Compare selected revisions'));
    await view.findText(english.knowledge_history_compare_unavailable);
    await view.click(view.button('Retry this exact comparison'));
    await view.findText(`Exact saved ${revisionB}`);
    const expectedPair = {
      current: { notebookId, documentId },
      pair: { leftRevisionId: revisionB, rightRevisionId: revisionA },
      binding: { viewer, csrfToken },
    };
    expect(pairs).toEqual([expectedPair, expectedPair]);
    await view.activate(view.button('Back to revisions'));
    expect(view.activeElement()).toBe(view.button('Compare selected revisions'));
    expect(historySelect('right').textContent).toContain(savedTitle(revisionA));
    expect(cursors).toEqual([null, 'exact +/= older']);
    await view.click(view.button('1'));
    await view.findText(savedTitle(revisionB));
    expect(historySelect('left').textContent).toContain(savedTitle(revisionB));
    expect(cursors).toEqual([null, 'exact +/= older', null]);
    await view.activate(view.button('Return to draft'));
    expect(view.activeElement()).toBe(view.button('Open revision history'));
    expect(title.value).toBe('Retained local words');
    expect(title.disabled).toBe(true);
    expect(view.button('Publish this exact version')).toBeDefined();
    await view.click(view.button(english.knowledge_private_retry_save));
    expect(saves).toHaveLength(2);
    expect(saves[0]).toBe(saves[1]);
    expect(readCalls).toBe(1);
    expect(publicationCalls).toBe(0);
    expect(JSON.stringify(mount.cachedValues())).not.toContain('Exact saved');
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    expect(historySelect('left').textContent).not.toContain(savedTitle(revisionB));
    expect(view.queryButton('1')).toBeUndefined();
    expect(view.button('Compare selected revisions').disabled).toBe(true);
  } finally {
    await mount.close();
  }
});

test('only current keyboard actions request focus; pointer, focus, key movement and departure cancel deferred focus', async () => {
  const mount = await harness();
  const reads: ReturnType<typeof deferred<KnowledgeHistoryRead>>[] = [];
  const ops = operations({
    history: {
      read: () => {
        const read = deferred<KnowledgeHistoryRead>();
        reads.push(read);
        return read.promise;
      },
      compare: async () => ({ state: 'unavailable' }),
    },
  });
  try {
    const view = await mount.mount(address, ops);
    const title = await view.findInput('Document title');
    await view.click(view.button('Open revision history'));
    reads.at(-1)!.resolve(page());
    await mount.flush();
    expect(view.activeElement()).not.toBe(view.historyHeading());
    await view.activate(view.button('Return to draft'));
    expect(view.activeElement()).toBe(view.button('Open revision history'));
    for (const movement of ['none', 'pointer', 'focus', 'key', 'departure']) {
      const count = reads.length;
      await view.activate(view.button('Open revision history'));
      expect(reads).toHaveLength(count + 1);
      const read = reads.at(-1)!;
      if (movement === 'pointer') await view.point(title);
      if (movement === 'focus') title.focus();
      if (movement === 'key') await view.key('[ArrowDown]');
      if (movement === 'departure') {
        await view.activate(view.button('Return to draft'));
        await view.click(view.button('Open revision history'));
      }
      const stayed = view.activeElement();
      read.resolve(movement === 'departure' ? { state: 'denied', status: 403 } : page(null, [revisionC]));
      await mount.flush();
      if (movement === 'none') expect(view.activeElement()).toBe(view.historyHeading());
      else expect(view.activeElement()).toBe(stayed);
      if (movement === 'departure') {
        view.expectMissingText(savedTitle(revisionC));
        reads.at(-1)!.resolve(page());
        await mount.flush();
        await view.findText(savedTitle(revisionB));
      }
      await view.activate(view.button('Return to draft'));
    }
  } finally {
    await mount.close();
  }
});

test('two editors resolve a stale-head save only after exact comparison, explicit head adoption and a deliberate save', async () => {
  const mount = await harness(2);
  let current = head();
  const intents: Array<Parameters<KnowledgePrivateOperations['revise']>[0]> = [];
  const pairs: unknown[] = [];
  const ops = operations({
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: current }),
    revise: async (intent) => {
      intents.push(intent);
      if (intent.expectedHeadRevisionId !== current.revisionId) return { state: 'conflict', status: 412 };
      current = { ...current, ...intent, revisionId: current.revisionId === revisionA ? revisionB : revisionC };
      return { state: 'acknowledged', receipt: { documentId, revisionId: current.revisionId } };
    },
    history: {
      read: async () => page(),
      compare: async (_current, pair) => {
        pairs.push(pair);
        return { state: 'ready', comparison: comparison() };
      },
    },
  });
  try {
    await mount.mount(address, ops);
    const first = mount.editor(0);
    const second = mount.editor(1);
    const firstTitle = await first.findInput('Document title');
    const secondTitle = await second.findInput('Document title');
    await first.setInput(firstTitle, 'First editor saved');
    await second.setInput(secondTitle, 'Second editor retained');
    await first.click(first.button('Save revision'));
    await first.findText(english.knowledge_private_readback_confirmed);
    await second.click(second.button('Save revision'));
    await second.findText(english.knowledge_private_conflict);
    await second.click(second.button('Read current version again'));
    await second.findText(english.knowledge_private_review_current_head);
    await second.click(second.button('Compare saved base and current head'));
    await second.findText('This is your retained local writing, not a saved revision.');
    expect(pairs).toEqual([{ leftRevisionId: revisionA, rightRevisionId: revisionB }]);
    expect(intents).toHaveLength(2);
    expect(secondTitle.value).toBe('Second editor retained');
    await second.click(second.button('Return to draft'));
    expect(second.button('Review current version before saving').disabled).toBe(true);
    await second.click(second.button(english.knowledge_private_use_reviewed_head));
    expect(intents).toHaveLength(2);
    await second.click(second.button('Save revision'));
    await second.findText(english.knowledge_private_readback_confirmed);
    expect(intents[2]!.expectedHeadRevisionId).toBe(revisionB);
    expect(intents[2]!.title).toBe('Second editor retained');
    expect(current.revisionId).toBe(revisionC);
  } finally {
    await mount.close();
  }
});

test('retirement discards late history and pair bodies, callbacks and focus work', async () => {
  const mount = await harness();
  const latePage = deferred<KnowledgeHistoryRead>();
  const latePair = deferred<KnowledgeHistoryCompareRead>();
  const first = operations({ history: { read: () => latePage.promise, compare: () => latePair.promise } });
  try {
    const view = await mount.mount(address, first);
    await view.findInput('Document title');
    await view.activate(view.button('Open revision history'));
    await mount.replace(
      address,
      operations(),
      { ...access, viewer: revisionC, csrfToken: 'next-csrf', owner: 'next-session' },
      'fr',
    );
    latePage.resolve(page(null, [revisionC]));
    await mount.flush();
    view.expectMissingText(savedTitle(revisionC));
    await mount.replace(address, first);
    latePage.resolve(page());
    // Use a fresh source for the comparison lifetime, then replace that source before its response arrives.
    const source = operations({ history: { read: async () => page(), compare: () => latePair.promise } });
    await mount.replace(address, source);
    await view.findInput('Document title');
    await view.click(view.button('Open revision history'));
    await view.findText(savedTitle(revisionB));
    await chooseRevision('left', revisionA);
    await chooseRevision('right', revisionB);
    await view.activate(view.button('Compare selected revisions'));
    await mount.replace(address, operations());
    await view.findInput('Document title');
    const survivor = view.button('Open revision history');
    survivor.focus();
    latePair.resolve({ state: 'ready', comparison: comparison() });
    await mount.flush();
    view.expectMissingText(`Exact saved ${revisionA}`);
    expect(view.activeElement()).toBe(survivor);
    expect(JSON.stringify(mount.cachedValues())).not.toContain('Exact saved');
  } finally {
    await mount.close();
  }
});

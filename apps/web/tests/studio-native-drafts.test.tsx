import { afterAll, expect, spyOn, test } from 'bun:test';
import { act, createElement } from 'react';
import { fromPlainText, type DocumentSnapshot } from '@rezics/document';
import type {
  ArticleReviewSnapshot,
  NativeDraftCreate,
  PublicationRecord,
  PublicationReview,
  StudioDocument,
  StudioInput,
  StudioPort,
  StudioResult,
  StudioSelection,
} from '../src/studio/contract';

import type { StudioDeviceDraftVault } from '../src/studio/device-draft-vault';
import type { DeviceDraftStatus } from '../src/studio/device-draft-visit';
import { installPostReadingDom } from './post-reading-dom';

// The edition model imports localized prices. Paraglide captures browser availability on first import.
const dom = installPostReadingDom();
const { editionDocumentDigest } = await import('../src/content-editions/edition-model');
const { StudioController } = await import('../src/studio/controller');
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('./helpers/authoring-mount');
const { getByRole, queryByRole, waitFor } = await import('@testing-library/dom');
const { StudioWorkspace } = await import('../src/studio/workspace');
const { m } = await import('../src/paraglide/messages.js');
const { workbenchCopy } = await import('../src/studio/workbench-copy');
const { writingControlsCopy } = await import('../src/studio/writing-controls-copy');
const { getLocale } = await import('../src/paraglide/runtime.js');
setAuthoringFixtureLocale('en');
afterAll(async () => {
  setAuthoringFixtureLocale('en');
  await dom.restore();
});

const projectId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const publishedRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const boardId = '0192f3a0-6c1e-7b2a-9d4e-000000000006';
const licence = 'CC-BY-4.0';
const body = fromPlainText('The exact acknowledged article body.', 'blocks') as DocumentSnapshot;
const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
const failure = (kind: 'uncertain' | 'unavailable') => ({
  ok: false as const,
  error: { kind, message: 'The operation did not finish. Retry the same operation.' },
});

async function selection(
  input: Readonly<{
    body?: DocumentSnapshot;
    postId?: string;
    revisionId?: string;
    title?: string;
    visibility?: 'draft' | 'published';
    permissions?: Readonly<{ edit: boolean; publish: boolean }>;
    native?: StudioSelection['native'];
  }> = {},
): Promise<StudioSelection> {
  const document = input.body ?? body;
  return {
    revision: {
      exact: {
        postId: input.postId ?? postId,
        revisionId: input.revisionId ?? revisionId,
        sha256: await editionDocumentDigest(document),
      },
      title: input.title ?? 'A private opening',
      body: document,
      mediaIds: [],
      savedAt: '2026-11-12T01:00:00.000Z',
    },
    visibility: input.visibility ?? 'draft',
    native: input.native ?? { threadId, boardId, licence, subjectIds: [] },
    permissions: input.permissions ?? { edit: true, publish: true },
  };
}

function input(initialSelection?: StudioSelection, rows: readonly StudioDocument[] = []): StudioInput {
  return {
    visitKey: 'account-native-drafts-test',
    projectId,
    title: 'Account drafts',
    profile: { kind: 'articles', seriesTitle: null },
    documents: { items: rows, nextCursor: 'opaque-next' },
    ...(initialSelection ? { initialSelection } : {}),
    publications: { items: [], nextCursor: null },
    canCreateDraft: true,
    nativeDrafts: true,
    canPublish: true,
  };
}

function port(options: { uncertainCreate?: boolean; uncertainPublish?: boolean } = {}) {
  let current: StudioSelection | null = null;
  let createCount = 0;
  let publishCount = 0;
  const createCalls: Array<NativeDraftCreate & { idempotencyKey: string }> = [];
  const publishCalls: Parameters<StudioPort['publish']>[0][] = [];
  const native = { threadId, boardId, licence, subjectIds: [] as readonly string[] };
  const value: StudioPort = {
    isCurrent: () => true,
    documents: async () => ok({ items: [], nextCursor: null }),
    open: async () => (current ? ok(current) : failure('unavailable')),
    createDraft: async () => failure('unavailable'),
    async createNativeDraft(command) {
      createCalls.push(structuredClone(command));
      createCount++;
      if (options.uncertainCreate && createCount === 1) return failure('uncertain');
      current = await selection({
        body: command.body,
        title: command.title,
        native: {
          ...native,
          boardId: command.placeId,
          licence: command.licence,
          subjectIds: command.subjectIds,
        },
      });
      return ok(current);
    },
    async saveDraft(command) {
      current = await selection({ body: command.body, title: command.title, revisionId: publishedRevisionId });
      return ok(current);
    },
    versions: async () => ok({ items: [], nextCursor: null }),
    revision: async () => (current ? ok(current.revision) : failure('unavailable')),
    async reviewPublication({ target }) {
      if (!current || target.kind !== 'article') return failure('unavailable');
      const snapshot: ArticleReviewSnapshot = {
        boardId: current.native!.boardId,
        licence: current.native!.licence,
        subjectIds: [...current.native!.subjectIds],
        mediaIds: [...current.revision.mediaIds],
        body: structuredClone(current.revision.body),
      };
      const review: PublicationReview = {
        reviewId: '',
        authority: 'local',
        target: structuredClone(target),
        expectedPublicationRevision: null,
        expiresAt: '9999-12-31T23:59:59.999Z',
        bookOutline: null,
        entries: [{ occurrenceId: null, title: current.revision.title, document: current.revision.exact }],
        notices: [],
        articleSnapshot: snapshot,
      };
      return ok(review);
    },
    async publish(command) {
      publishCalls.push(structuredClone(command));
      publishCount++;
      if (options.uncertainPublish && publishCount === 1) return failure('uncertain');
      if (!current || command.review.target.kind !== 'article') return failure('unavailable');
      current = await selection({
        body: command.review.articleSnapshot!.body,
        revisionId: publishedRevisionId,
        title: command.review.entries[0]!.title,
        visibility: 'published',
        permissions: { edit: false, publish: false },
        native: {
          threadId,
          boardId: command.review.articleSnapshot!.boardId,
          licence: command.review.articleSnapshot!.licence,
          subjectIds: command.review.articleSnapshot!.subjectIds,
        },
      });
      const record: PublicationRecord = {
        publicationId: `post:${postId}`,
        revision: publishedRevisionId,
        publishedAt: null,
        state: 'published',
        entries: [{ occurrenceId: null, title: current.revision.title, document: current.revision.exact }],
        readbackSelection: current,
      };
      return ok(record);
    },
    publications: async () => ok({ items: [], nextCursor: null }),
  };
  return { value, createCalls, publishCalls, current: () => current };
}

const createInput: NativeDraftCreate = {
  placeId: boardId,
  title: 'A private opening',
  body,
  licence,
  subjectIds: [],
  mediaIds: [],
};

test('device recovery protects pending changes, retries failed writes and removal, and stops on a changed token', async () => {
  const { admitDeviceDraftViewer, deviceViewerObservationTime } = await import('../src/session/device-draft-viewer');
  const { DeviceDraftVisit } = await import('../src/studio/device-draft-visit');
  const admission = await import('../src/studio/authoring-admission');
  const opening = await selection();
  const scope = { accountId: projectId, authorizationEpoch: '7', projectId, postId };
  const controller = new StudioController(input(opening), {
    ...port().value,
    readCurrentDraft: async () => ok(opening),
  });
  const writes: [string, string | null][] = [];
  const removals: string[] = [];
  const statuses: DeviceDraftStatus[] = [];
  const vault: StudioDeviceDraftVault = {
    read: async () => ({ state: 'ready', entry: null }),
    async write(draft, token) {
      writes.push([draft.local.title, token]);
      if (writes.length === 1) throw new Error('Storage closed');
      if (writes.length === 3) return { state: 'unavailable' };
      if (writes.length === 5) return { state: 'changed' };
      return { state: 'saved', token: 'token-' + writes.length };
    },
    async remove(token) {
      removals.push(token);
      if (removals.length === 1) throw new Error('Storage closed');
      return { state: 'removed' };
    },
    close() {},
  };
  const protectedOnUnload = () => {
    const event = new window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const expectStatus = (status: DeviceDraftStatus) => waitFor(() => expect(statuses.at(-1)).toBe(status));
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const markers = new Map<string, string>();
  const storage = {
    getItem: (key: string) => markers.get(key) ?? null,
    setItem(key: string, value: string) {
      markers.set(key, value);
    },
  } satisfies Pick<Storage, 'getItem' | 'setItem'>;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  const grant = spyOn(admission, 'readStudioAuthoringAdmission').mockResolvedValue('available');
  const disconnect = controller.connect();
  const visit = new DeviceDraftVisit(
    controller,
    scope,
    vault,
    null,
    opening.revision,
    opening.revision,
    (status) => statuses.push(status),
    () => {
      throw new Error('Unexpected denial');
    },
  );
  let stop: (() => void) | undefined;
  try {
    expect(admitDeviceDraftViewer(projectId, scope.authorizationEpoch, deviceViewerObservationTime())).toBe(true);
    stop = visit.connect();
    expect(protectedOnUnload()).toBe(false);
    controller.changeTitle('First edit');
    expect(protectedOnUnload()).toBe(true);
    await expectStatus('unavailable');
    expect(protectedOnUnload()).toBe(true);
    visit.retry();
    await expectStatus('ready');
    expect(writes).toEqual([
      ['First edit', null],
      ['First edit', null],
    ]);
    expect(protectedOnUnload()).toBe(false);

    controller.changeTitle('Second edit');
    controller.changeTitle('Newer edit');
    await expectStatus('unavailable');
    visit.retry();
    await expectStatus('ready');
    expect(writes.slice(2)).toEqual([
      ['Second edit', 'token-2'],
      ['Newer edit', 'token-2'],
    ]);

    controller.discard();
    await expectStatus('unavailable');
    expect(protectedOnUnload()).toBe(true);
    visit.retry();
    await expectStatus('ready');
    expect(removals).toEqual(['token-4', 'token-4']);
    expect(protectedOnUnload()).toBe(false);

    controller.changeTitle('Conflicting edit');
    await expectStatus('changed');
    visit.retry();
    expect(writes).toHaveLength(5);
    expect(protectedOnUnload()).toBe(true);
  } finally {
    stop?.();
    disconnect();
    grant.mockRestore();
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
  expect(protectedOnUnload()).toBe(false);
});

test('native Studio creation retries the same private intent after an uncertain response', async () => {
  const fixture = port({ uncertainCreate: true });
  const controller = new StudioController(input(), fixture.value);
  const disconnect = controller.connect();
  try {
    expect(await controller.createNativeDraft(createInput)).toBe(false);
    expect(controller.snapshot().issue?.kind).toBe('uncertain');
    expect(await controller.retry()).toBe(true);
    expect(fixture.createCalls).toHaveLength(2);
    expect(fixture.createCalls[1]).toEqual(fixture.createCalls[0]);
    expect(fixture.current()?.visibility).toBe('draft');
    expect(fixture.current()?.native).toEqual({ threadId, boardId, licence, subjectIds: [] });
  } finally {
    disconnect();
  }
});

test('draft and publication pages commit only on success and retry the exact first address', async () => {
  const { firstCursorPage, nextCursorPage } = await import('../src/search/visited-pages');
  const drafts: (string | null)[] = [];
  const publications: (string | null)[] = [];
  const controller = new StudioController(
    { ...input(), documentCursor: 'opaque/resumed', publications: { items: [], nextCursor: 'opaque/release' } },
    {
      ...port().value,
      documents: async ({ cursor }) => {
        drafts.push(cursor);
        return drafts.length === 1 ? failure('unavailable') : ok({ items: [], nextCursor: 'opaque-next' });
      },
      publications: async ({ cursor }) => {
        publications.push(cursor);
        return publications.length === 2 ? failure('unavailable') : ok({ items: [], nextCursor: null });
      },
    },
  );
  const disconnect = controller.connect();
  try {
    const resumed = controller.snapshot().documentPages;
    expect(resumed.at(-1)?.cursor).toBe('opaque/resumed');
    expect(resumed.at(-1)?.page).toBeUndefined();
    const first = firstCursorPage();
    expect(await controller.loadDocuments(first)).toBe(false);
    expect(controller.snapshot().documentPages).toBe(resumed);
    expect(await controller.retry()).toBe(true);
    expect(drafts).toEqual([null, null]);
    expect(controller.snapshot().documentPages).toBe(first);
    expect(controller.snapshot().failedDocumentPages).toBeNull();
    const second = nextCursorPage(controller.snapshot().publicationPages, 'opaque/release')!;
    expect(await controller.loadPublications(second)).toBe(true);
    expect(await controller.loadPublications(first)).toBe(false);
    expect(controller.snapshot().publicationPages).toBe(second);
    expect(publications).toEqual(['opaque/release', null]);
  } finally {
    disconnect();
  }
});

test('native Studio keeps its account inventory bounded when a new row is acknowledged', async () => {
  const fixture = port();
  const rows = Array.from({ length: 20 }, (_, index) => ({
    postId: `older-${index}`,
    title: `Older draft ${index}`,
    revisionId,
    updatedAt: '2026-11-12T01:00:00.000Z',
    state: 'draft' as const,
  }));
  const controller = new StudioController(input(undefined, rows), fixture.value);
  const disconnect = controller.connect();
  try {
    expect(await controller.createNativeDraft(createInput)).toBe(true);
    expect(controller.snapshot().documents.items).toHaveLength(20);
    expect(controller.snapshot().documents.items[0]?.postId).toBe(postId);
    expect(controller.snapshot().documents.nextCursor).toBe('opaque-next');
  } finally {
    disconnect();
  }
});

test('editing a selected account draft retires its local acknowledged-revision review', async () => {
  const fixture = port();
  const controller = new StudioController(input(), fixture.value);
  const disconnect = controller.connect();
  try {
    expect(await controller.createNativeDraft(createInput)).toBe(true);
    await controller.reviewPublication();
    expect(controller.snapshot().review?.authority).toBe('local');
    controller.changeTitle('A later private edit');
    expect(controller.snapshot().review).toBeNull();
    expect(controller.snapshot().selected?.dirty).toBe(true);
  } finally {
    disconnect();
  }
});

test('uncertain article publication retries its frozen exact revision and reads back acknowledgement', async () => {
  const fixture = port({ uncertainPublish: true });
  const controller = new StudioController(input(), fixture.value);
  const disconnect = controller.connect();
  try {
    expect(await controller.createNativeDraft(createInput)).toBe(true);
    await controller.reviewPublication();
    const frozen = structuredClone(controller.snapshot().review!);
    expect(await controller.publish()).toBe(false);
    expect(controller.snapshot().issue?.kind).toBe('uncertain');
    expect(await controller.retry()).toBe(true);
    expect(fixture.publishCalls).toHaveLength(2);
    expect(fixture.publishCalls[1]).toEqual(fixture.publishCalls[0]);
    expect(fixture.publishCalls[1]?.review.target).toEqual(frozen.target);
    expect(fixture.publishCalls[1]?.review.articleSnapshot).toEqual(frozen.articleSnapshot);
    expect(controller.snapshot().published?.state).toBe('published');
    expect(controller.snapshot().selected?.source.visibility).toBe('published');
    expect(controller.snapshot().selected?.source.revision.body).toEqual(frozen.articleSnapshot?.body);
  } finally {
    disconnect();
  }
});

test('direct creation opens the existing composer once and honors its capability', async () => {
  for (const canCreateDraft of [true, false]) {
    const fixture = port();
    const mounted = await mountAuthoringFixture(
      createElement(StudioWorkspace, {
        input: { ...input(), canCreateDraft },
        port: fixture.value,
        startCreating: true,
      }),
    );
    try {
      const form = queryByRole(mounted.host, 'form', { name: m.studio_account_create() });
      expect(Boolean(form)).toBe(canCreateDraft);
      expect(fixture.createCalls).toHaveLength(0);
      if (form) {
        expect(getByRole(mounted.host, 'heading', { name: m.rw_studio_discussion_drafts() })).toBeTruthy();
        expect(queryByRole(mounted.host, 'heading', { name: m.studio_workspace_articles() })).toBeNull();
        await act(async () => getByRole(mounted.host, 'button', { name: workbenchCopy.en.returnToDocument }).click());
        await act(async () => getByRole(mounted.host, 'button', { name: workbenchCopy.en.newDraft }).click());
        expect(getByRole(mounted.host, 'form', { name: m.studio_account_create() })).toBe(form);
      }
    } finally {
      await mounted.close();
    }
  }
});

test('a saved text opening exposes the native image tool in the mounted account editor', async () => {
  const opening = await selection({ body: fromPlainText('Saved text opening', 'text') });
  const mounted = await mountAuthoringFixture(
    createElement(StudioWorkspace, { input: input(opening), port: port().value }),
  );
  try {
    const insert = await waitFor(() => getByRole(mounted.host, 'button', { name: 'Insert', exact: true }));
    await act(async () => insert.click());
    await waitFor(() => expect(getByRole(document.body, 'button', { name: 'Image', exact: true })).toBeTruthy());
  } finally {
    await mounted.close();
  }
});

test('an authorized draft locates a heading issue and reopens with its last edit and word target', async () => {
  const fixture = port();
  const accountPort: StudioPort = { ...fixture.value, draftDeviceAccount: () => projectId };
  const draft = await selection({
    body: {
      ...body,
      doc: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2, id: 'opening' }, content: [{ type: 'text', text: 'Opening' }] },
          { type: 'heading', attrs: { level: 4, id: 'jump' }, content: [{ type: 'text', text: 'A jump' }] },
          { type: 'paragraph', attrs: { id: 'last' }, content: [{ type: 'text', text: 'Alpha beta' }] },
        ],
      },
    },
  });
  const mount = (selection: StudioSelection) =>
    mountAuthoringFixture(createElement(StudioWorkspace, { input: input(selection), port: accountPort }));
  const editorView = (host: HTMLElement) => {
    const element = getByRole(host, 'textbox', { name: m.studio_workspace_article_document() });
    return (
      element as HTMLElement & {
        editor: {
          view: {
            state: {
              doc: { content: { size: number } };
              selection: { $head: { parent: { attrs: { id: string } }; parentOffset: number } };
              tr: { insertText: (text: string, from: number) => unknown };
            };
            dispatch: (transaction: unknown) => void;
          };
        };
      }
    ).editor.view;
  };
  const button = (host: HTMLElement, name: string) =>
    getByRole(host, 'button', { name, exact: true }) as HTMLButtonElement;
  const first = await mount(draft);
  try {
    await act(async () => button(first.host, m.editor_workbench_outline()).click());
    const finding = m.editor_workbench_outline_skipped_heading({ number: '2', previousLevel: '2', level: '4' });
    await act(async () => button(first.host, finding).click());
    const view = editorView(first.host);
    expect(view.state.selection.$head.parent.attrs.id).toBe('jump');
    expect(queryByRole(first.host, 'button', { name: m.studio_workspace_resume_editing() })).toBeNull();

    const target = getByRole(first.host, 'textbox', { name: m.studio_word_target_label() });
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(target, '7');
      target.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await act(async () => button(first.host, m.studio_word_target_save()).click());
    expect(getByRole(first.host, 'progressbar').getAttribute('aria-valuetext')).toBe('5 of 7 words');

    await act(async () => view.dispatch(view.state.tr.insertText(' revised', view.state.doc.content.size - 1)));
    await waitFor(() => expect(button(first.host, m.studio_workspace_save()).disabled).toBe(false));
    await act(async () => button(first.host, m.studio_workspace_save()).click());
    await waitFor(() => expect(fixture.current()?.revision.exact.revisionId).toBe(publishedRevisionId));
  } finally {
    await first.close();
  }

  const saved = fixture.current()!;
  const reopened = await mount(saved);
  try {
    await waitFor(() => expect(button(reopened.host, m.studio_workspace_resume_editing())).toBeTruthy());
    const view = editorView(reopened.host);
    expect(view.state.selection.$head.parent.attrs.id).not.toBe('last');
    await act(async () => button(reopened.host, m.studio_workspace_resume_editing()).click());
    expect(view.state.selection.$head.parent.attrs.id).toBe('last');
    expect(view.state.selection.$head.parentOffset).toBe('Alpha beta revised'.length);
    await act(async () => button(reopened.host, m.editor_workbench_outline()).click());
    expect(getByRole(reopened.host, 'progressbar').getAttribute('aria-valuetext')).toBe('6 of 7 words');
    expect(fixture.current()).toBe(saved);
    expect(fixture.publishCalls).toHaveLength(0);
  } finally {
    await reopened.close();
    window.localStorage.removeItem(`rezics.studio.edit-position.v1:${JSON.stringify([projectId, postId])}`);
    window.localStorage.removeItem(`rezics:studio:word-target:v1:${JSON.stringify([projectId, postId])}`);
  }
});

const structuredHtml =
  '<h2>First structured heading</h2><p>A <strong>formatted</strong> opening with a <a href="https://example.org/source">source</a>.</p><ul><li><p>First point</p></li><li><p>Second point</p></li></ul><table><tbody><tr><th><p>Column</p></th></tr><tr><td><p>Preserved cell</p></td></tr></tbody></table><pre><code>const draft = "unsaved";</code></pre>';

async function mountComposer(fixture = port(), initialInput = input()) {
  const content = (input: StudioInput) =>
    createElement(StudioWorkspace, {
      input,
      port: fixture.value,
      draftChoices: {
        realms: {
          page: async () => ({ realms: [], next: null }),
          find: async (_viewer, query) =>
            query.realmId === boardId ? { realmId: boardId, title: 'Coastal readers', address: null } : null,
        },
        subjects: async (text) => [{ id: 'subject-' + text, title: text, cover: null, typeLabel: 'Book', types: [] }],
      },
    });
  const mounted = await mountAuthoringFixture(content(initialInput));
  const { host } = mounted;
  const enter = async () => {
    await act(async () => {
      const control = getByRole(host, 'button', { name: workbenchCopy[getLocale()].newDraft, exact: true });
      control.focus();
      control.click();
    });
  };
  try {
    expect(queryByRole(host, 'form', { name: m.studio_account_create() })).toBeNull();
    await enter();
  } catch (error) {
    try {
      await mounted.close();
    } finally {
      throw error;
    }
  }
  const form = () => getByRole(host, 'form', { name: m.studio_account_create() });
  const field = (name: string) =>
    getByRole(
      name === m.realm_picker_input() ? document.body : form(),
      name === m.own_drafts_subjects() ? 'combobox' : 'textbox',
      { name, exact: true },
    );
  const button = (name: string) =>
    getByRole(name === m.home_realm_lookup() || name === m.home_realm_select() ? document.body : form(), 'button', {
      name,
      exact: true,
    }) as HTMLButtonElement;
  const change = async (name: string, value: string) => {
    await act(async () => {
      const control = field(name);
      control.focus();
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value')!.set!.call(control, value);
      control.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
  };
  const paste = async (html: string, editor = field(m.studio_account_body())) => {
    await act(async () => {
      editor.focus();
      const clipboardData = new dom.window.DataTransfer();
      clipboardData.setData('text/html', html);
      editor.dispatchEvent(new dom.window.ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
    });
  };
  const insertText = async (text: string, element = field(m.studio_account_body())) => {
    // Use the mounted EditorView text path to exercise the pending snapshot publisher, not clipboard admission.
    const { editor } = element as HTMLElement & {
      editor: {
        view: {
          state: { tr: { insertText: (text: string) => unknown } };
          dispatch: (transaction: unknown) => void;
        };
      };
    };
    await act(async () => editor.view.dispatch(editor.view.state.tr.insertText(text)));
  };
  return {
    host,
    enter,
    form,
    field,
    button,
    change,
    paste,
    insertText,
    warnsOnBrowserDeparture: () => {
      const event = new dom.window.Event('beforeunload', { cancelable: true });
      dom.window.dispatchEvent(event);
      return event.defaultPrevented;
    },
    history: async (kind: 'historyUndo' | 'historyRedo') => {
      await act(async () => {
        const editor = field(m.studio_account_body());
        editor.focus();
        editor.dispatchEvent(
          new dom.window.InputEvent('beforeinput', { inputType: kind, bubbles: true, cancelable: true }),
        );
      });
    },
    click: async (name: string) => {
      await act(async () => {
        const control = button(name);
        control.focus();
        control.click();
      });
    },
    fill: async () => {
      await act(async () => button(writingControlsCopy(getLocale()).properties).click());
      await act(async () => button(m.realm_picker_choose()).click());
      await change(m.realm_picker_input(), boardId);
      await act(async () => button(m.home_realm_lookup()).click());
      await act(async () => button(m.home_realm_select()).click());
      await change(m.studio_account_title(), 'Structured before save');
      await paste(structuredHtml);
      await waitFor(() => {
        expect(field(m.studio_account_body()).querySelector('h2')?.textContent).toBe('First structured heading');
        expect(field(m.studio_account_body()).querySelector('td')?.textContent).toBe('Preserved cell');
        expect(button(m.studio_workspace_preview()).disabled).toBe(false);
        expect(button(m.studio_account_create()).disabled).toBe(false);
      });
    },
    replace: async (reason: 'visit' | 'locale') => {
      expect(getLocale()).toBe('en');
      if (reason === 'locale') setAuthoringFixtureLocale('ja');
      // Change only one owner of the composer lifetime at a time.
      const next = reason === 'locale' ? initialInput : { ...initialInput, visitKey: 'replacement-visit' };
      await mounted.render(content(next));
      expect(getLocale()).toBe(reason === 'locale' ? 'ja' : 'en');
      expect(queryByRole(host, 'form', { name: m.studio_account_create() })).toBeNull();
      await enter();
    },
    close: mounted.close,
  };
}

test('native unsent preview, metadata and undo survive return to the same saved document', async () => {
  const saved = await selection();
  const v = await mountComposer(port(), input(saved));
  try {
    const selectedEditor = v.host.querySelector('.studio-document .tiptap');
    await v.fill();
    const editor = v.field(m.studio_account_body());
    await v.click(m.studio_workspace_preview());
    const returnToDocument = getByRole(v.host, 'button', { name: workbenchCopy.en.returnToDocument });
    await v.click(m.wide_document_code_inspect());
    expect(getByRole(document.body, 'dialog')).toBeTruthy();
    // The host can retire a visit while its inspector makes surrounding controls inert.
    await act(async () => returnToDocument.click());
    await waitFor(() => expect(queryByRole(document.body, 'dialog')).toBeNull());
    expect(v.host.querySelector('.studio-document .tiptap')).toBe(selectedEditor);
    expect(getByRole(v.host, 'textbox', { name: m.studio_workspace_article_document() })).toBe(selectedEditor);
    expect(queryByRole(v.host, 'form', { name: m.studio_account_create() })).toBeNull();
    const departure = new dom.window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(departure);
    expect(departure.defaultPrevented).toBe(true);
    await v.enter();
    expect(getByRole(v.form(), 'region', { name: m.studio_workspace_preview_region() })).toBeTruthy();
    expect(getByRole(v.form(), 'group', { name: m.studio_account_review_destination() }).textContent).toContain(
      'Coastal readers',
    );
    expect((v.field(m.studio_account_title()) as HTMLTextAreaElement).value).toBe('Structured before save');
    await v.click(m.studio_workspace_write());
    expect(v.field(m.studio_account_body())).toBe(editor);
    await v.history('historyUndo');
    expect(editor.querySelector('table')).toBeNull();
    await v.history('historyRedo');
    await waitFor(() => expect(v.button(m.studio_account_create()).disabled).toBe(false));
    expect(editor.querySelector('table')).not.toBeNull();
  } finally {
    await v.close();
  }
});

test('real initial composer previews and creates one structured snapshot with all native operands, then continues the exact Post', async () => {
  const f = port();
  const v = await mountComposer(f);
  try {
    await v.fill();
    expect(v.warnsOnBrowserDeparture()).toBe(true);
    const editor = v.field(m.studio_account_body());
    await v.click(m.studio_workspace_preview());
    const preview = getByRole(v.form(), 'region', { name: m.studio_workspace_preview_region() });
    expect(preview.querySelector('h2')?.textContent).toBe('First structured heading');
    expect(preview.querySelector('strong')?.textContent).toBe('formatted');
    expect(preview.querySelectorAll('li')).toHaveLength(2);
    expect(preview.querySelector('td')?.textContent).toBe('Preserved cell');
    const reader = preview.querySelector('[data-slot="post-reading-body"]');
    expect(reader).not.toBeNull();
    expect(v.button(m.wide_document_table_inspect())).toBeTruthy();
    expect(v.button(m.wide_document_code_inspect())).toBeTruthy();
    expect(v.button(m.post_references_title())).toBeTruthy();
    expect(preview.textContent).toContain(m.studio_workspace_preview_unsaved());
    await v.change(m.studio_account_title(), 'Reviewed opening');
    expect(preview.querySelector('[data-slot="post-reading-body"]')).toBe(reader);
    await v.click(m.studio_workspace_write());
    expect(v.field(m.studio_account_body())).toBe(editor);
    await v.history('historyUndo');
    expect(editor.querySelector('table')).toBeNull();
    await v.history('historyRedo');
    await waitFor(() => expect(v.button(m.studio_account_create()).disabled).toBe(false));
    expect(v.button(writingControlsCopy(getLocale()).properties).getAttribute('aria-expanded')).toBe('true');
    await v.change(m.own_drafts_licence(), licence);
    for (const title of ['alpha', 'beta']) {
      await v.change(m.own_drafts_subjects(), title);
      const option = await waitFor(() => getByRole(document.body, 'option', { name: new RegExp(title) }));
      await act(async () => option.click());
    }
    await v.change(m.own_drafts_media(), 'media-a, media-b');
    await v.click(m.studio_workspace_preview());
    await v.click(m.studio_account_create());
    await waitFor(() => expect(f.createCalls).toHaveLength(1));
    await waitFor(() =>
      expect(queryByRole(v.host, 'textbox', { name: m.studio_workspace_article_document() })).not.toBeNull(),
    );
    await v.enter();
    expect((v.field(m.studio_account_title()) as HTMLTextAreaElement).value).toBe('');
    await act(async () => getByRole(v.host, 'button', { name: workbenchCopy.en.returnToDocument }).click());
    const command = f.createCalls[0]!;
    expect(command).toMatchObject({
      placeId: boardId,
      title: 'Reviewed opening',
      licence,
      subjectIds: ['subject-alpha', 'subject-beta'],
      mediaIds: ['media-a', 'media-b'],
    });
    expect(command.body.doc.content?.map((node) => node.type)).toContain('heading');
    expect(command.body.doc.content?.map((node) => node.type)).toContain('bulletList');
    expect(command.body.doc.content?.map((node) => node.type)).toContain('table');
    const acknowledged = getByRole(v.host, 'textbox', { name: m.studio_workspace_article_document() });
    expect(acknowledged.querySelector('h2')?.textContent).toBe('First structured heading');
    expect(acknowledged.querySelector('td')?.textContent).toBe('Preserved cell');
    expect(f.current()?.revision.exact.postId).toBe(postId);
    expect(f.current()?.revision.body).toEqual(command.body);
    expect(v.warnsOnBrowserDeparture()).toBe(false);
  } finally {
    await v.close();
  }
});

test('pending and invalid editor snapshots cannot preview or submit a stale body', async () => {
  const f = port();
  const v = await mountComposer(f);
  try {
    await v.fill();
    const editor = v.field(m.studio_account_body());
    await v.click(m.studio_workspace_preview());
    await v.insertText('x'.repeat(2 * 1024 * 1024), editor);
    expect(v.form().querySelector('[data-slot="post-reading-body"]')).toBeNull();
    expect(v.button(m.studio_account_create()).disabled).toBe(true);
    expect(v.button(m.studio_workspace_write()).disabled).toBe(false);
    await act(async () => v.form().dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    expect(f.createCalls).toHaveLength(0);
    await waitFor(() => expect(v.form().textContent).toContain(m.studio_workspace_snapshot_error()));
    expect(v.button(m.studio_account_create()).disabled).toBe(true);
    expect(editor.textContent).toContain('xxxx');
    await v.click(m.studio_workspace_write());
    await v.history('historyUndo');
    await v.paste('<p>Recovered working text</p>');
    await waitFor(() => expect(v.button(m.studio_account_create()).disabled).toBe(false));
    expect((v.field(m.studio_account_title()) as HTMLTextAreaElement).value).toBe('Structured before save');
    await v.click(m.studio_workspace_preview());
    expect(v.form().querySelector('[data-slot="post-reading-body"]')).not.toBeNull();
  } finally {
    await v.close();
  }
});

for (const panel of ['references', 'code'] as const) {
  for (const departure of ['body', 'write', 'visit', 'locale'] as const) {
    test(`unsent ${panel} inspection retires on ${departure} replacement without late copy focus`, async () => {
      const copied: string[] = [];
      const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      const copy = Promise.withResolvers<void>();
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text: string) => {
            copied.push(text);
            return copy.promise;
          },
        },
      });
      const outside = document.createElement('button');
      document.body.append(outside);
      try {
        const f = port();
        const v = await mountComposer(f);
        try {
          await v.fill();
          const editor = v.field(m.studio_account_body());
          await v.click(m.studio_workspace_preview());
          const write = v.button(m.studio_workspace_write());
          await v.click(panel === 'references' ? m.post_references_title() : m.wide_document_code_inspect());
          const dialog = getByRole(document.body, 'dialog');
          if (panel === 'references')
            await act(async () =>
              getByRole(dialog, 'button', { name: m.post_references_entry({ number: 1, label: 'source' }) }).click(),
            );
          await act(async () =>
            getByRole(dialog, 'button', {
              name: panel === 'references' ? m.post_references_copy() : m.wide_document_code_copy(),
              exact: true,
            }).click(),
          );
          expect(copied).toHaveLength(1);
          expect(copied[0]).toContain(panel === 'references' ? 'https://example.org/source' : 'const draft');
          if (departure === 'write') await act(async () => write.click());
          else if (departure === 'body') await v.paste('<p>A newer working snapshot</p>', editor);
          else await v.replace(departure);
          await waitFor(() => expect(queryByRole(document.body, 'dialog')).toBeNull());
          outside.focus();
          await act(async () => copy.resolve());
          expect(document.activeElement).toBe(outside);
          expect(v.host.textContent).not.toContain(m.post_references_copy_success({}, { locale: 'en' }));
          expect(v.host.textContent).not.toContain(m.wide_document_code_copied({}, { locale: 'en' }));
          expect(f.createCalls).toHaveLength(0);
        } finally {
          await v.close();
        }
      } finally {
        copy.resolve();
        setAuthoringFixtureLocale('en');
        outside.remove();
        if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    });
  }
}

test('unknown creation replays its original structured intent and preserves later local edits after acknowledgement', async () => {
  const f = port({ uncertainCreate: true });
  const v = await mountComposer(f);
  try {
    await v.fill();
    await v.click(m.studio_account_create());
    await waitFor(() => expect(v.button(m.studio_native_retry()).disabled).toBe(false));
    const frozen = structuredClone(f.createCalls[0]!);
    await v.click(m.home_realm_clear());
    expect(v.form().textContent).toContain('Coastal readers');
    await v.change(m.studio_account_title(), 'Later unsent title');
    await v.paste('<h3>Later unsent heading</h3>');
    await waitFor(() => expect(v.form().textContent).not.toContain(m.studio_workspace_snapshot_pending()));
    expect(v.button(m.studio_account_create()).disabled).toBe(true);
    expect(v.form().textContent).toContain(m.studio_native_later_edits());
    const editor = v.field(m.studio_account_body());
    await act(async () => getByRole(v.host, 'button', { name: workbenchCopy.en.returnToDocument }).click());
    expect(queryByRole(v.host, 'form', { name: m.studio_account_create() })).toBeNull();
    await v.enter();
    expect(v.field(m.studio_account_body())).toBe(editor);
    await v.click(m.studio_native_retry());
    await waitFor(() => expect(v.form().textContent).toContain(m.studio_native_retained()));
    expect(f.createCalls[1]).toEqual(frozen);
    expect((v.field(m.studio_account_title()) as HTMLTextAreaElement).value).toBe('Later unsent title');
    expect(getByRole(v.form(), 'group', { name: m.studio_account_review_destination() }).textContent).toContain(
      m.ctxw_global(),
    );
    expect(v.field(m.studio_account_body()).textContent).toContain('Later unsent heading');
    expect(f.current()?.revision.body).toEqual(frozen.body);
    expect(v.warnsOnBrowserDeparture()).toBe(true);
  } finally {
    await v.close();
  }
});

test('definite failure retains the document and cancellation uses explicit discard with workspace departure protection', async () => {
  const f = port();
  f.value.createNativeDraft = async () => ({
    ok: false,
    error: { kind: 'denied', message: 'This destination is not admitted.' },
  });
  const v = await mountComposer(f);
  try {
    await v.fill();
    await v.click(m.studio_account_create());
    await waitFor(() => expect(v.form().textContent).toContain(m.studio_native_failed()));
    expect(v.field(m.studio_account_body()).querySelector('table')).not.toBeNull();
    const departure = new dom.window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(departure);
    expect(departure.defaultPrevented).toBe(true);
    await v.click(m.studio_workspace_discard_review());
    await v.click(m.studio_workspace_keep_changes());
    expect(v.field(m.studio_account_body()).querySelector('h2')).not.toBeNull();
    await v.click(m.studio_workspace_preview());
    await v.click(m.studio_workspace_discard_review());
    await v.click(m.studio_workspace_discard());
    expect(v.form().querySelector('[data-slot="post-reading-body"]')).toBeNull();
    expect((v.field(m.studio_account_title()) as HTMLTextAreaElement).value).toBe('');
    expect(v.field(m.studio_account_body()).textContent).toBe('');
    expect(v.warnsOnBrowserDeparture()).toBe(false);
  } finally {
    await v.close();
  }
});

test('visit and locale replacement retire the unsent editor, old creation result and late focus', async () => {
  for (const replacement of ['visit', 'locale'] as const) {
    const f = port();
    const create = f.value.createNativeDraft!;
    const prepared = Promise.withResolvers<AbortSignal>();
    const response = Promise.withResolvers<void>();
    f.value.createNativeDraft = async (command, request) => {
      const result = await create(command, request);
      prepared.resolve(request);
      await response.promise;
      return result;
    };
    const v = await mountComposer(f);
    try {
      await v.fill();
      await v.click(m.studio_account_create());
      expect(f.createCalls).toHaveLength(1);
      const signal = await prepared.promise;
      expect(signal.aborted).toBe(false);
      await v.replace(replacement);
      expect(signal.aborted).toBe(true);
      await v.click(writingControlsCopy(getLocale()).properties);
      const destination = v.button(m.realm_picker_choose());
      await act(async () => {
        destination.focus();
        response.resolve();
      });
      await waitFor(() =>
        expect(queryByRole(v.host, 'textbox', { name: m.studio_workspace_article_document() })).toBeNull(),
      );
      expect(v.field(m.studio_account_title())).toHaveProperty('value', '');
      expect(document.activeElement).toBe(destination);
      expect(v.warnsOnBrowserDeparture()).toBe(false);
    } finally {
      response.resolve();
      await v.close();
      setAuthoringFixtureLocale('en');
    }
  }
});

test('a definite rejection of an unknown replay releases the form without discarding its structured body', async () => {
  const f = port({ uncertainCreate: true });
  const create = f.value.createNativeDraft!;
  let count = 0;
  f.value.createNativeDraft = async (...args) => {
    if (++count === 2)
      return { ok: false, error: { kind: 'denied', message: 'The original destination denied the request.' } };
    return create(...args);
  };
  const v = await mountComposer(f);
  try {
    await v.fill();
    await v.click(m.studio_account_create());
    await waitFor(() => expect(v.button(m.studio_native_retry()).disabled).toBe(false));
    await v.click(m.studio_native_retry());
    await waitFor(() => expect(v.form().textContent).toContain(m.studio_native_failed()));
    expect(v.button(m.studio_account_create()).disabled).toBe(false);
    expect(v.button(m.studio_workspace_discard_review()).disabled).toBe(false);
    expect(v.field(m.studio_account_body()).querySelector('table')).not.toBeNull();
  } finally {
    await v.close();
  }
});

test('a delayed first acknowledgement keeps edits made while creation is sending', async () => {
  const f = port();
  const create = f.value.createNativeDraft!;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.value.createNativeDraft = async (...args) => {
    const result = await create(...args);
    await gate;
    return result;
  };
  const v = await mountComposer(f);
  try {
    await v.fill();
    await v.click(m.studio_account_create());
    await v.change(m.studio_account_title(), 'Written while sending');
    await v.paste('<p>Later working body</p>');
    await waitFor(() => expect(v.button(m.studio_workspace_preview()).disabled).toBe(false));
    await v.click(m.studio_workspace_preview());
    const reader = v.form().querySelector('[data-slot="post-reading-body"]');
    await act(async () => release());
    await waitFor(() => expect(v.form().textContent).toContain(m.studio_native_retained()));
    expect((v.field(m.studio_account_title()) as HTMLTextAreaElement).value).toBe('Written while sending');
    expect(reader?.textContent).toContain('Later working body');
    expect(v.form().querySelector('[data-slot="post-reading-body"]')).toBe(reader);
    expect(v.form().textContent).toContain(m.studio_workspace_preview_unsaved());
    expect(f.current()?.revision.title).toBe('Structured before save');
    expect(JSON.stringify(f.current()?.revision.body)).not.toContain('Later working body');
  } finally {
    release();
    await v.close();
  }
});

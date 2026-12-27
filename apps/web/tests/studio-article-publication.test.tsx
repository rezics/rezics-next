import { discussionForm, readDiscussionForm } from './helpers/discussion-form';
import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, useSyncExternalStore } from 'react';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import type { PublicationReview, StudioPort, StudioResult, StudioSelection } from '../src/studio/contract';
import { installPostReadingDom } from './post-reading-dom';

const loadForm = mock(readDiscussionForm);
mock.module('../src/threads/discussion-form-transport', () => ({ readDiscussionForm: loadForm }));
const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { getByRole, queryByRole, waitFor } = await import('@testing-library/dom');
const { fromMarkdown, fromPlainText, normalizeDocument, withDocumentIds } = await import('@rezics/document');
const { editionDocumentDigest } = await import('../src/content-editions/edition-model');
const { StudioController } = await import('../src/studio/controller');
const { StudioPublication } = await import('../src/studio/publication');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
setLocale('en', { reload: false });
afterAll(async () => {
  await dom.restore();
  mock.restore();
});

const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
const mediaId = '00000000-0000-8000-8000-000000000005';
function structuredBody() {
  const prose = fromMarkdown(
    '## Frozen heading\n\n- First point\n- Second point\n\n> Quoted evidence\n\nA [source](https://example.org/source).\n\n### Notes\n\n1. >!Concealed note!<\n\n```ts\nconst frozen = "exact";\n```',
    'blocks',
  );
  const cell = (type: string, text: string): DocumentNode => ({
    type,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  return normalizeDocument({
    ...prose,
    doc: withDocumentIds({
      type: 'doc',
      content: [
        ...prose.doc.content!,
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [cell('tableHeader', 'Frozen column'), cell('tableHeader', 'Value')] },
            { type: 'tableRow', content: [cell('tableCell', 'Frozen cell'), cell('tableCell', 'Exact value')] },
          ],
        },
        { type: 'image', attrs: { src: mediaId, alt: 'Supplied alt' } },
      ],
    }),
  });
}

const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000133';
async function fixture(unknown = false, realm = false) {
  const body = structuredBody();
  let current: StudioSelection = {
    revision: {
      exact: { postId: 'post', revisionId: 'saved', sha256: await editionDocumentDigest(body) },
      title: 'Frozen article',
      body,
      mediaIds: [mediaId],
      savedAt: '2026-11-14T06:00:00Z',
    },
    native: { threadId: 'thread', boardId: 'exact-board', licence: 'CC-BY-4.0', subjectIds: ['exact-subject'] },
    visibility: 'draft',
    permissions: { edit: true, publish: true },
  };
  const unused = mock(async (): Promise<never> => {
    throw new Error('Unexpected read or write while reviewing.');
  });
  const commands: Parameters<StudioPort['publish']>[0][] = [];
  let gate: Promise<void> | null = null;
  const port: StudioPort = {
    isCurrent: () => true,
    documents: unused,
    createDraft: unused,
    saveDraft: unused,
    versions: unused,
    revision: unused,
    publications: unused,
    open: async () => ok(current),
    async reviewPublication({ target }) {
      const review: PublicationReview = {
        reviewId: '',
        authority: 'local',
        target: structuredClone(target),
        bookOutline: null,
        expectedPublicationRevision: null,
        expiresAt: '9999-12-31T23:59:59.999Z',
        notices: [],
        entries: [{ occurrenceId: null, title: current.revision.title, document: current.revision.exact }],
        articleSnapshot: {
          ...(realm ? { realm: { id: realmId, accountId: 'account' } } : {}),
          boardId: 'exact-board',
          licence: 'CC-BY-4.0',
          subjectIds: ['exact-subject'],
          mediaIds: [mediaId],
          body: structuredClone(current.revision.body),
        },
      };
      return ok(review);
    },
    async publish(command) {
      commands.push(structuredClone(command));
      if (gate) await gate;
      if (realm) {
        if (commands.length === 1) {
          const page = discussionForm(realmId);
          page.policyRevision = 1;
          loadForm.mockImplementation(async () => ({ kind: 'ready', page, typeLabels: {} }));
          return { ok: false, error: { kind: 'stale', message: 'Conflict', recheckClassification: true } };
        }
        if (commands.length === 2) return { ok: false, error: { kind: 'uncertain', message: 'Lost reply' } };
        if (commands.length === 3)
          return { ok: false, error: { kind: 'withdrawn', message: 'Concealed', recheckClassification: true } };
      }
      if (unknown && commands.length === 1) return { ok: false, error: { kind: 'uncertain', message: 'Lost reply' } };
      current = {
        ...current,
        visibility: 'published',
        revision: { ...current.revision, exact: { ...current.revision.exact, revisionId: 'published' } },
      };
      return ok({
        publicationId: 'publication',
        revision: 'published',
        state: 'published',
        publishedAt: null,
        entries: [{ occurrenceId: null, title: current.revision.title, document: current.revision.exact }],
        readbackSelection: current,
      });
    },
  };
  const controller = new StudioController(
    {
      visitKey: 'frozen-article-test',
      projectId: 'account',
      title: 'Column',
      profile: { kind: 'articles', seriesTitle: null },
      initialSelection: current,
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: false,
      canPublish: true,
    },
    port,
  );
  const disconnect = controller.connect();
  await controller.reviewPublication();
  return {
    controller,
    disconnect,
    commands,
    unused,
    hold: (value: Promise<void> | null) => {
      gate = value;
    },
    observeLater: async () => {
      const later = fromPlainText('Later private saved text', 'blocks');
      current = {
        ...current,
        visibility: 'draft',
        revision: {
          ...current.revision,
          body: later,
          exact: { ...current.revision.exact, revisionId: 'later', sha256: await editionDocumentDigest(later) },
        },
      };
      await controller.open('post');
    },
  };
}

async function mount(f: Awaited<ReturnType<typeof fixture>>, labels = false, workingBody?: DocumentSnapshot) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  function View() {
    const state = useSyncExternalStore(f.controller.subscribe, f.controller.snapshot, f.controller.snapshot);
    return (
      <StudioPublication
        controller={f.controller}
        state={workingBody && state.selected ? { ...state, selected: { ...state.selected, body: workingBody } } : state}
        {...(labels
          ? {
              articlePresentation: () => ({
                destinationLabel: 'Human destination',
                licenceLabel: 'Human licence',
                subjectLabels: { 'exact-subject': 'Human subject' },
              }),
            }
          : {})}
      />
    );
  }
  await act(async () => root.render(<View />));
  return {
    host,
    close: async () => {
      await act(async () => root.unmount());
      host.remove();
      f.disconnect();
    },
  };
}
function consent(host: HTMLElement) {
  const control = getByRole(host, 'checkbox')
    .closest('label')
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!control) throw new Error('Missing article publication consent');
  return control;
}

const button = (host: HTMLElement, name: string) =>
  getByRole(host, 'button', { name, exact: true }) as HTMLButtonElement;

test('frozen review preserves structured reading and inspectable operands without using working text or resolving media', async () => {
  const f = await fixture();
  const view = await mount(f, false, fromPlainText('Live working text must not enter review', 'blocks'));
  try {
    expect(getByRole(view.host, 'heading', { name: 'Frozen heading' })).toBeTruthy();
    expect(view.host.querySelector('blockquote')?.textContent).toBe('Quoted evidence');
    expect(view.host.querySelector('[data-slot="document-body"] ul li')?.textContent).toBe('First point');
    expect(view.host.querySelector('th[scope="col"]')?.textContent).toBe('Frozen column');
    expect(view.host.querySelector('td')?.textContent).toBe('Frozen cell');
    expect(view.host.querySelector('pre code')?.textContent).toContain('const frozen = "exact";');
    expect(getByRole(view.host, 'link', { name: 'source' }).getAttribute('href')).toBe('https://example.org/source');
    expect(view.host.textContent).not.toContain('Live working text');
    expect(view.host.textContent).toContain(m.studio_article_unnamed_destination());
    const decision = await openResourceDetails(view.host, m.studio_revision_exact());
    expect(decision.textContent).toContain('exact-board');
    await closeResourceDetails(decision);
    const references = await openResourceDetails(view.host, m.studio_article_references());
    expect(references.textContent).toContain('exact-subject');
    expect(references.textContent).toContain(mediaId);
    await closeResourceDetails(references);
    expect(view.host.querySelector('img, video, audio, iframe')).toBeNull();
    expect(button(view.host, m.studio_release_publish_article()).disabled).toBe(true);
    expect(f.commands).toHaveLength(0);
    expect(f.unused).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test('equal-byte review replacement retires consent, operand details, wide inspection and late clipboard focus; editing retires the replacement', async () => {
  const f = await fixture();
  const view = await mount(f, true);
  let finishCopy!: () => void;
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: () =>
        new Promise<void>((resolve) => {
          finishCopy = resolve;
        }),
    },
  });
  const outside = document.createElement('button');
  outside.textContent = 'Outside review';
  document.body.append(outside);
  try {
    expect(view.host.textContent).toContain('Human destination');
    expect(view.host.textContent).toContain('Human licence');
    await act(async () => {
      consent(view.host).click();
      getByRole(view.host, 'button', { name: m.thread_reveal_spoiler() }).click();
    });
    const references = await openResourceDetails(view.host, m.studio_article_references());
    expect(references.textContent).toContain('Human subject');
    await closeResourceDetails(references);
    expect(button(view.host, m.studio_release_publish_article()).disabled).toBe(false);
    await act(async () => button(view.host, m.wide_document_code_inspect()).click());
    const dialog = getByRole(document.body, 'dialog');
    await act(async () => button(dialog, m.wide_document_code_copy()).click());
    const first = f.controller.snapshot().review;
    await act(async () => {
      await f.controller.reviewPublication();
    });
    expect(f.controller.snapshot().review).not.toBe(first);
    expect(f.controller.snapshot().review?.articleSnapshot).toEqual(first?.articleSnapshot);
    await waitFor(() => expect(queryByRole(document.body, 'dialog')).toBeNull());
    expect(consent(view.host).checked).toBe(false);
    expect(button(view.host, m.studio_release_publish_article()).disabled).toBe(true);
    expect(view.host.querySelector('.document-spoiler-revealed')).toBeNull();
    expect(queryByRole(document.body, 'dialog', { name: m.studio_article_references() })).toBeNull();
    outside.focus();
    await act(async () => finishCopy());
    expect(document.activeElement).toBe(outside);
    expect(view.host.textContent).not.toContain(m.wide_document_code_copied());
    await act(async () => button(view.host, m.wide_document_table_inspect()).click());
    await act(async () => f.controller.changeTitle('A later private edit'));
    await waitFor(() => expect(queryByRole(document.body, 'dialog')).toBeNull());
    expect(view.host.querySelector('[data-slot="post-reading-body"]')).toBeNull();
    expect(f.commands).toHaveLength(0);
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    outside.remove();
    await view.close();
  }
});

test('sending and uncertain publication replay the same frozen intent without renewed consent, then keep acknowledgement distinct from later current reads', async () => {
  const f = await fixture(true);
  const view = await mount(f);
  const publishes = spyOn(f.controller, 'publish');
  let finish!: () => void;
  f.hold(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  try {
    await act(async () => consent(view.host).click());
    expect(view.host.textContent).toContain(m.studio_article_consented());
    await act(async () => button(view.host, m.studio_release_publish_article()).click());
    expect(view.host.textContent).toContain(m.studio_article_sending());
    expect(button(view.host, m.library_collection_move_cancel_review()).disabled).toBe(true);
    await act(async () => {
      finish();
      await publishes.mock.results[0]?.value;
    });
    f.hold(null);
    expect(view.host.textContent).toContain(m.studio_article_uncertain());
    expect(queryByRole(view.host, 'checkbox')).toBeNull();
    expect(button(view.host, m.studio_article_retry()).disabled).toBe(false);
    expect(button(view.host, m.studio_release_refresh()).disabled).toBe(true);
    const frozen = f.controller.snapshot().review;
    await act(async () => {
      button(view.host, m.studio_article_retry()).click();
      await publishes.mock.results[1]?.value;
    });
    expect(f.commands).toHaveLength(2);
    expect(f.commands[1]).toEqual(f.commands[0]);
    expect(f.commands[1]?.review).toEqual(frozen);
    const outcome = getByRole(view.host, 'article', { name: 'Frozen article' });
    const open = getByRole(outcome, 'link', { name: m.board_feed_open_thread() });
    expect(open.getAttribute('href')).toContain('/threads/thread?post=post#post-post');
    expect(view.host.querySelector('[data-slot="post-reading-body"]')).toBeNull();
    expect(queryByRole(view.host, 'region', { name: m.studio_article_current() })).toBeNull();
    await act(async () => {
      await f.observeLater();
    });
    const current = getByRole(view.host, 'region', { name: m.studio_article_current() });
    const later = await openResourceDetails(current, m.studio_revision_exact());
    expect(later.textContent).toContain('later');
    await closeResourceDetails(later);
    const receipt = await openResourceDetails(view.host, m.studio_revision_exact());
    expect(receipt.textContent).toContain(m.studio_release_receipt({ revision: 'published' }));
    await closeResourceDetails(receipt);
    expect(f.controller.snapshot().published?.readbackSelection?.revision.exact.revisionId).toBe('published');
    expect(f.controller.snapshot().selected?.source.revision.exact.revisionId).toBe('later');
    expect(f.unused).not.toHaveBeenCalled();
  } finally {
    publishes.mockRestore();
    await view.close();
  }
});

test('a refreshed empty Realm policy retires Studio consent while a refused replay preserves the original article command', async () => {
  const f = await fixture(false, true);
  const view = await mount(f);
  const publish = () => button(view.host, m.studio_release_publish_article());
  const retry = () => button(view.host, m.studio_article_retry());
  const frozen = f.controller.snapshot().review;
  try {
    await act(async () => consent(view.host).click());
    await act(async () => publish().click());
    expect(f.commands[0]?.classification).toEqual({ policyRevision: 0, choices: [] });
    expect(f.controller.snapshot().review).toBe(frozen);
    expect(view.host.textContent).toContain(m.rfc_changed());
    expect(view.host.textContent).toContain(m.rfc_none());
    expect(consent(view.host).checked).toBe(false);
    expect(publish().disabled).toBe(true);
    await act(async () => consent(view.host).click());
    await act(async () => publish().click());
    expect(f.commands[1]?.classification).toEqual({ policyRevision: 1, choices: [] });
    expect(f.commands[1]?.idempotencyKey).not.toBe(f.commands[0]?.idempotencyKey);
    const reads = loadForm.mock.calls.length;
    await act(async () => retry().click());
    expect(f.controller.hasUnresolvedCommand()).toBe(true);
    expect(f.commands[2]).toEqual(f.commands[1]);
    expect(loadForm.mock.calls.length).toBe(reads);
    expect(view.host.textContent).toContain(m.rfc_verify());
    expect(publish().disabled).toBe(true);
    await act(async () => retry().click());
    expect(f.commands[3]).toEqual(f.commands[1]);
    expect(f.controller.hasUnresolvedCommand()).toBe(false);
  } finally {
    loadForm.mockImplementation(readDiscussionForm);
    await view.close();
  }
});

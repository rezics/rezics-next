import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { act, createElement } from 'react';
import { fromMarkdown, fromPlainText, withDocumentIds } from '@rezics/document';
import { prepareWriting } from '../src/threads/local-writing-draft';
import { m } from '../src/paraglide/messages.js';
import { getLocale, localizeHref } from '../src/paraglide/runtime.js';
import { subjectHref } from '../src/subject/subject-href';
import { threadHref } from '../src/threads/thread-href';
import {
  readSelectedOwnDraft,
  type OwnDraftReader,
  type OwnDraftSelectionRequest,
} from '../src/threads/own-drafts/model';

import { accountId, identity, mountOwnDrafts, postId, row, selected, threadId } from './own-drafts-fixture';
const revisionId = row().revisionId;

test('explicit selection reads one exact current draft; stale or concealed revisions stay unavailable', async () => {
  const entry = row();
  const calls: OwnDraftSelectionRequest[] = [];
  let stale = false;
  const reader: OwnDraftReader = {
    list: async () => ({ state: 'ready', viewer: { accountId, authnEpoch: 2 }, drafts: [entry], next: null }),
    resume: async (request) => {
      calls.push(request);
      return {
        revision: stale ? 'newer-revision' : revisionId,
        post: {
          id: postId,
          threadId,
          parentId: null,
          mediaIds: entry.mediaIds,
          body: fromPlainText('Only this chosen body', 'blocks'),
        },
      };
    },
  };

  await reader.list({ accountId }, new AbortController().signal);
  expect(calls).toHaveLength(0);
  const chosen = await readSelectedOwnDraft(reader, identity, entry, new AbortController().signal);
  expect(calls).toEqual([{ accountId, authnEpoch: 2, id: postId, threadId }]);
  expect(typeof chosen).not.toBe('string');
  stale = true;
  expect(await readSelectedOwnDraft(reader, identity, entry, new AbortController().signal)).toBe('stale');
  expect(calls).toHaveLength(2);
  const retired = new AbortController();
  retired.abort();
  expect(await readSelectedOwnDraft(reader, identity, entry, retired.signal)).toBe('unavailable');
  expect(calls).toHaveLength(2);
});

test('mounted inventory bounds selected reads and retires bodies, advice and late effects with their owner', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/drafts' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    HTMLFormElement: window.HTMLFormElement,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { createRoot } = await import('react-dom/client');
  const { OwnDraftsPage } = await import('../src/threads/own-drafts/page');
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host);
  const button = (label: string) => [...host.querySelectorAll('button')].find((node) => node.textContent === label)!;
  let reads = 0;
  let pages = 0;
  let pending: ((value: Awaited<ReturnType<OwnDraftReader['resume']>>) => void) | undefined;
  let selectedSignal: AbortSignal | undefined;
  const selection = {
    revision: revisionId,
    post: {
      id: postId,
      threadId,
      parentId: null,
      mediaIds: row().mediaIds,
      body: fromPlainText('Private selected bytes', 'blocks'),
    },
  };
  const reader = (size: number): OwnDraftReader => ({
    async list(request) {
      pages++;
      const drafts = request.cursor
        ? []
        : Array.from({ length: size }, (_, index) => (index === 0 ? row() : row({ id: `other-${index}` })));
      return { state: 'ready', viewer: { accountId, authnEpoch: 2 }, drafts, next: request.cursor ? null : 'opaque' };
    },
    async resume(_request, signal) {
      reads++;
      selectedSignal = signal;
      return new Promise((resolve) => {
        pending = resolve;
      });
    },
  });
  const render = async (source: OwnDraftReader, owner = identity, active = true) => {
    await act(async () => {
      root.render(createElement(OwnDraftsPage, { identity: owner, active, reader: source }));
    });
  };
  const click = async (label: string) => {
    await act(async () => button(label).click());
  };
  try {
    for (const size of [1, 10, 20]) {
      const source = reader(size);
      await render(source);
      expect(host.querySelectorAll('li')).toHaveLength(size);
      const before = reads;
      await click('Inspect draft privately');
      expect(reads).toBe(before + 1);
      expect(window.document.activeElement?.tagName).toBe('H1');
      await act(async () => {
        pending!(selection);
      });
      expect(host.querySelectorAll('article')).toHaveLength(1);
      expect(host.textContent).toContain('Private selected bytes');
      await click('Return to drafts');
      expect(window.document.activeElement?.textContent).toBe('Inspect draft privately');
      await click('Continue to older drafts');
      expect(host.querySelectorAll('li')).toHaveLength(0);
      expect(host.textContent).not.toContain('Private selected bytes');
      expect(reads).toBe(before + 1);
    }
    // No hidden refill, including the sparse page: one request per explicitly opened page.
    expect(pages).toBe(6);
    for (const change of ['account', 'credential', 'locale', 'source', 'inactive', 'reader'] as const) {
      const source = reader(1);
      await render(source);
      await click('Inspect draft privately');
      const late = pending!;
      const next =
        change === 'account'
          ? { ...identity, accountId: 'another-account' }
          : change === 'credential'
            ? { ...identity, callerEpoch: 'new-credential' }
            : change === 'locale'
              ? { ...identity, locale: 'ja' as const }
              : change === 'source'
                ? { ...identity, source: 'replacement' }
                : identity;
      await render(change === 'reader' ? reader(1) : source, next, change !== 'inactive');
      expect(selectedSignal?.aborted).toBe(true);
      await act(async () => {
        late(selection);
      });
      expect(host.textContent).not.toContain('Private selected bytes');
      expect(host.querySelector('article')).toBeNull();
    }
  } finally {
    await act(async () => root.unmount());
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});

test('browser writing stays separate until the person names it as the editor source', async () => {
  const locale: typeof identity.locale = 'ja';
  const unknownSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000006';
  const entry = row({ subjectIds: [unknownSubjectId] });
  const native = selected(entry, 'Server-saved body');
  native.post.body = fromMarkdown(
    '## Server-saved body\n\n> A retained quotation\n\n- A retained item\n\nBefore >!Server secret!< after.\n\n```ts\nconst server = 1;\n```\n\nSee [^Server-1].\n\n[^Server-1]: Server citation',
    'blocks',
  );
  const browser = {
    slot: 0,
    actor: accountId,
    scope: { kind: 'thread' as const, boardId: entry.board.id, subjects: [] },
    revision: 'browser-local-revision',
    updated: 1_798_000_000_000,
    bytes: 0,
    state: 'unsent' as const,
    payload: prepareWriting(
      'Browser-only title',
      fromMarkdown(
        '## Independent browser body\n\nBefore >!Browser secret!< after.\n\n- A browser item\n\nSee [^Browser-1].\n\n[^Browser-1]: Browser citation',
        'blocks',
      ),
    ),
  };
  const reader: OwnDraftReader = {
    list: async () => {
      listReads++;
      return { state: 'ready', viewer: { accountId, authnEpoch: 2 }, drafts: [entry], next: null };
    },
    resume: async () => {
      selectedReads++;
      return native;
    },
  };
  let listReads = 0;
  let selectedReads = 0;
  let localReads = 0;
  const writes: unknown[] = [];
  const fixture = await mountOwnDrafts();
  try {
    await fixture.render({
      identity: { ...identity, locale },
      active: true,
      reader,
      localWritingReader: {
        load: async () => {
          localReads++;
          return browser;
        },
      },
      commands: {
        async write(input) {
          writes.push(input);
          return { ok: false, reason: 'unavailable' };
        },
        async erase() {
          return { ok: true };
        },
        async readback() {
          return 'unavailable';
        },
      },
    });
    const expectedThreadHref = localizeHref(threadHref({ id: entry.threadId, title: entry.title }), { locale });
    const expectedBoardHref = localizeHref('/discussions', { locale });
    const inventoryLinks = [...fixture.host.querySelectorAll('a')];
    expect(inventoryLinks.find((link) => link.textContent === entry.title)?.getAttribute('href')).toBe(
      expectedThreadHref,
    );
    expect(inventoryLinks.find((link) => link.textContent === entry.board.title)?.getAttribute('href')).toBe(
      expectedBoardHref,
    );
    await fixture.click(m.own_drafts_inspect({}, { locale }));
    expect(fixture.host.textContent).toContain('Server-saved body');
    expect(fixture.host.textContent).toContain('Independent browser body');
    expect(fixture.host.textContent).toContain(m.own_drafts_choose_body({}, { locale }));
    const previews = fixture.host.querySelectorAll<HTMLElement>('[data-slot="post-reading-body"]');
    expect(previews).toHaveLength(2);
    // The account UI locale cannot become an unknown body's language.
    expect(previews[0]?.lang).toBe('en');
    expect(previews[1]?.lang).toBe('');
    expect(previews[0]?.querySelector('[data-slot="document-footnotes"]')?.getAttribute('aria-label')).toBe(
      m.document_footnotes({}, { locale }),
    );
    expect(previews[0]?.querySelector('summary')?.textContent).toContain(m.document_footnote({}, { locale }));
    expect(
      [...previews[0]!.querySelectorAll('a[aria-label]')].map((link) => link.getAttribute('aria-label')),
    ).toContain(`${m.document_go_to_footnote({}, { locale })} Server-1`);
    const openFootnote = async (preview: Element) =>
      act(async () => {
        const details = preview.querySelector('details') as HTMLDetailsElement;
        details.open = true;
        details.dispatchEvent(new fixture.window.Event('toggle'));
      });
    await openFootnote(previews[0]!);
    expect(previews[0]?.textContent).toContain('Server citation');
    expect(previews[1]?.textContent).not.toContain('Server citation');
    await openFootnote(previews[1]!);
    expect(previews[1]?.textContent).toContain('Browser citation');
    expect(previews[0]?.textContent).not.toContain('Browser citation');
    expect(previews[0]?.querySelector('blockquote')?.textContent).toContain('A retained quotation');
    expect(previews[0]?.querySelector('ul li')?.textContent).toContain('A retained item');
    expect(previews[0]?.querySelector('pre code')?.textContent).toContain('const server = 1;');
    const headings = [...fixture.host.querySelectorAll<HTMLHeadingElement>('[data-slot="post-reading-body"] h2')];
    expect(headings.every((heading) => heading.id.length > 0)).toBe(true);
    expect(new Set(headings.map((heading) => heading.id)).size).toBe(2);
    const browserReveal = previews[1]?.querySelector<HTMLButtonElement>('.document-spoiler');
    await act(async () => browserReveal!.click());
    expect(previews[1]?.querySelector('.document-spoiler-revealed')?.textContent).toBe('Browser secret');
    expect(previews[0]?.querySelector('.document-spoiler-revealed')).toBeNull();
    expect(writes).toHaveLength(0);
    expect(listReads).toBe(1);
    expect(selectedReads).toBe(1);
    expect(localReads).toBe(1);
    const expectedSubjectHref = subjectHref({ id: unknownSubjectId, label: '' }, locale).href;
    const subjectLink = [...fixture.host.querySelectorAll('a')].find(
      (link) => link.getAttribute('href') === expectedSubjectHref,
    );
    if (!subjectLink) throw new Error('Missing localized Subject reference');
    expect(subjectLink.textContent).toContain(m.own_drafts_inspect_subject({}, { locale }));
    expect(subjectLink.textContent).toContain(unknownSubjectId);
    expect(subjectLink.target).toBe('_blank');
    expect(subjectLink.rel).toBe('noreferrer');
    subjectLink.click();
    expect(fixture.host.textContent).toContain('Server-saved body');
    expect(fixture.host.textContent).toContain('Independent browser body');
    expect([listReads, selectedReads, localReads, writes.length]).toEqual([1, 1, 1, 0]);
    await fixture.click(m.own_drafts_use_browser({}, { locale }));
    expect(fixture.host.textContent).toContain(m.own_drafts_browser_source({}, { locale: getLocale() }));
    expect(fixture.host.textContent).toContain('Independent browser body');
    expect(fixture.window.document.activeElement?.textContent).toBe(m.own_drafts_browser_source());
    expect(fixture.host.textContent).not.toContain('Server-saved body');
    expect(writes).toHaveLength(0);
  } finally {
    await fixture.close();
  }
});

test('Return to drafts keeps edited server and browser writing on Stay and discards only on deliberate departure', async () => {
  const entry = row();
  const browser = {
    slot: 0,
    actor: accountId,
    scope: { kind: 'thread' as const, boardId: entry.board.id, subjects: [] },
    revision: 'browser-local-revision',
    updated: 1_798_000_000_000,
    bytes: 0,
    state: 'unsent' as const,
    payload: {
      title: 'Browser-only title',
      body: fromPlainText('Independent browser body', 'blocks'),
      text: 'Independent browser body',
      attachmentRepair: false,
    },
  };
  const reader: OwnDraftReader = {
    list: async () => ({ state: 'ready', viewer: { accountId, authnEpoch: 2 }, drafts: [entry], next: null }),
    resume: async () => selected(entry, 'Server-saved body'),
  };
  const fixture = await mountOwnDrafts();
  const { m } = await import('../src/paraglide/messages.js');
  const storybookRequire = createRequire(createRequire(import.meta.url).resolve('storybook/test'));
  const { default: userEvent } = await import(storybookRequire.resolve('@testing-library/user-event'));
  const user = userEvent.setup({ document: fixture.window.document });
  const settle = async (ready: () => boolean) => {
    for (let n = 0; n < 120 && !ready(); n++) {
      await act(async () => {
        await new Promise<void>((resolve) => fixture.window.setTimeout(resolve, 10));
      });
    }
    expect(ready()).toBe(true);
  };
  const prompt = () => fixture.window.document.querySelector('[role="alertdialog"]');
  const sourceLabel = (source: 'server' | 'browser') =>
    source === 'server' ? m.own_drafts_server_source() : m.own_drafts_browser_source();
  const editor = () =>
    [...fixture.host.querySelectorAll<HTMLElement>('[role="textbox"]')].find((node) =>
      node.classList.contains('ProseMirror'),
    );
  try {
    await fixture.render({
      identity,
      active: true,
      reader,
      localWritingReader: { load: async () => browser },
      commands: {
        async write() {
          return { ok: false, reason: 'unavailable' };
        },
        async erase() {
          return { ok: true };
        },
        async readback() {
          return 'unavailable';
        },
      },
    });
    for (const source of ['server', 'browser'] as const) {
      await fixture.click('Inspect draft privately');
      await fixture.click(source === 'server' ? 'Use server-saved body in editor' : 'Use browser-saved body in editor');
      const currentEditor = editor();
      expect(currentEditor).toBeDefined();
      // Happy DOM has no native contenteditable insertion. Send a real transaction through the mounted editor.
      const { view } = (
        currentEditor as HTMLElement & {
          editor: {
            view: {
              state: { doc: { content: { size: number } }; tr: { insertText(text: string, at: number): unknown } };
              dispatch(transaction: unknown): void;
            };
          };
        }
      ).editor;
      await act(async () => {
        await user.click(currentEditor!);
        view.dispatch(view.state.tr.insertText(' resumed changes', view.state.doc.content.size - 1));
        await user.tab();
      });
      await settle(
        () =>
          editor()?.textContent?.includes('resumed changes') === true &&
          [...fixture.host.querySelectorAll('button')].some(
            (b) => b.textContent === m.thread_edit_save() && !b.disabled,
          ),
      );
      const exactMarkup = editor()?.innerHTML;
      const returnButton = [...fixture.host.querySelectorAll('button')].find(
        (node) => node.textContent === m.own_drafts_return({}, { locale: 'en' }),
      )!;
      await act(async () => user.click(returnButton));
      await settle(() => prompt() !== null);
      expect(prompt()?.textContent).toContain(m.thread_authoring_leave_unsaved());
      await fixture.click(m.thread_authoring_stay());
      await settle(() => prompt() === null && fixture.window.document.activeElement === returnButton);
      expect(editor()?.innerHTML).toBe(exactMarkup);
      expect(fixture.host.textContent).toContain(sourceLabel(source));
      expect(editor()?.textContent).toContain('resumed changes');

      await act(async () => user.click(returnButton));
      await settle(() => prompt() !== null);
      expect(prompt()?.textContent).toContain(m.thread_authoring_leave_unsaved());
      await fixture.click(m.thread_authoring_leave());
      await settle(
        () => prompt() === null && fixture.window.document.activeElement?.textContent === 'Inspect draft privately',
      );
      expect(editor()).toBeUndefined();
      expect(fixture.host.textContent).not.toContain('resumed changes');
      expect(fixture.window.document.activeElement?.textContent).toBe('Inspect draft privately');
    }
  } finally {
    await fixture.close();
  }
});

test('comparison tables identify their draft source and remain keyboard focusable', async () => {
  const { OwnDraftBodyPreview } = await import('../src/threads/own-drafts/body-preview');
  const fixture = await mountOwnDrafts();
  const table = () => ({
    type: 'table',
    attrs: { lang: 'ja' },
    content: [
      {
        type: 'tableRow',
        content: ['Column A', 'Column B'].map((text) => ({
          type: 'tableHeader',
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        })),
      },
    ],
  });
  const prose = fromPlainText('Same body', 'blocks');
  const document = {
    ...prose,
    doc: withDocumentIds({ ...prose.doc, content: [...prose.doc.content!, table(), table()] }),
  };
  const sources = ['server', 'browser', 'readback'] as const;
  try {
    await fixture.renderComponent(
      createElement(
        'div',
        null,
        sources.map((source) =>
          createElement(OwnDraftBodyPreview, {
            key: source,
            document,
            source,
            visitKey: source,
            documentLanguage: 'ja',
            locale: 'en',
            current: () => true,
          }),
        ),
      ),
    );
    const regions = [...fixture.host.querySelectorAll<HTMLElement>('.wide-document-table-scroll[role="region"]')];
    expect(regions).toHaveLength(6);
    const linkedText = (element: HTMLElement, attribute: string) => {
      const id = element.getAttribute(attribute);
      return id ? fixture.window.document.getElementById(id)?.textContent : undefined;
    };
    expect(regions.map((region) => linkedText(region, 'aria-labelledby'))).toEqual(
      [m.own_drafts_server_source(), m.own_drafts_browser_source(), m.own_drafts_readback_heading()].flatMap((name) => [
        `${name} · ${m.wide_document_table_title()} 1`,
        `${name} · ${m.wide_document_table_title()} 2`,
      ]),
    );
    for (const region of regions) {
      expect(linkedText(region, 'aria-describedby')).toBe(m.wide_document_table_scroll());
      expect(region.querySelector('th')?.textContent).toBe('Column A');
      expect(region.tabIndex).toBe(0);
      region.focus();
      expect(fixture.window.document.activeElement).toBe(region);
    }
  } finally {
    await fixture.close();
  }
});

test('equal preview replacement retires disclosure, a wide inspector and late clipboard focus', async () => {
  const { OwnDraftBodyPreview } = await import('../src/threads/own-drafts/body-preview');
  const fixture = await mountOwnDrafts();
  const prose = fromMarkdown(
    '## Same supplied heading\n\nBefore >!Private conclusion!< after.\n\nSee [^Source-1].\n\n[^Source-1]: Private footnote\n\n```ts\nconst privateValue = 42;\n```',
    'blocks',
  );
  const document = {
    ...prose,
    doc: withDocumentIds({
      ...prose.doc,
      content: [
        ...prose.doc.content!,
        { type: 'image', attrs: { src: 'unavailable-media', alt: 'Unavailable supplied image' } },
      ],
    }),
  };
  let finishCopy: (() => void) | undefined;
  const originalClipboard = Object.getOwnPropertyDescriptor(fixture.window.navigator, 'clipboard');
  Object.defineProperty(fixture.window.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: () =>
        new Promise<void>((resolve) => {
          finishCopy = resolve;
        }),
    },
  });
  const render = (visitKey: string, source: 'server' | 'browser' = 'server', supplied = document) =>
    fixture.renderComponent(
      createElement(OwnDraftBodyPreview, {
        document: supplied,
        source,
        visitKey,
        documentLanguage: 'ja',
        locale: 'en',
        current: () => true,
      }),
    );
  try {
    await render('first');
    expect(fixture.host.querySelector('img')).toBeNull();
    expect(fixture.host.querySelector('[role="img"]')?.textContent).toContain('Unavailable supplied image');
    await fixture.click(m.thread_reveal_spoiler());
    expect(fixture.host.querySelector('.document-spoiler-revealed')?.textContent).toBe('Private conclusion');
    const details = fixture.host.querySelector('details') as HTMLDetailsElement;
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new fixture.window.Event('toggle'));
    });
    expect(fixture.host.textContent).toContain('Private footnote');
    const headingId = fixture.host.querySelector('h2')?.id;
    await fixture.click(m.wide_document_code_inspect());
    const dialog = fixture.window.document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const copy = [...dialog!.querySelectorAll('button')].find(
      (button) => button.textContent === m.wide_document_code_copy(),
    );
    await act(async () => copy!.click());
    expect(finishCopy).toBeDefined();
    await render('replacement', 'server', structuredClone(document));
    expect(fixture.window.document.querySelector('[role="dialog"]')).toBeNull();
    expect(fixture.host.querySelector('.document-spoiler-revealed')).toBeNull();
    expect(fixture.host.querySelector('details')?.hasAttribute('open')).toBe(false);
    expect(fixture.host.textContent).not.toContain('Private footnote');
    expect(fixture.host.querySelector('h2')?.id).not.toBe(headingId);
    const focus = fixture.window.document.activeElement;
    await act(async () => finishCopy!());
    expect(fixture.window.document.activeElement).toBe(focus);
    expect(fixture.host.textContent).not.toContain(m.wide_document_code_copied());
    await fixture.renderComponent(
      createElement(OwnDraftBodyPreview, {
        document: null,
        fallbackText: 'Text-only recovery',
        source: 'browser',
        visitKey: 'text',
        documentLanguage: null,
        locale: 'en',
        current: () => true,
      }),
    );
    expect(fixture.host.textContent).toContain(m.own_drafts_browser_text_fallback());
    expect(fixture.host.textContent).toContain('Text-only recovery');
    expect(fixture.host.querySelector('[data-slot="post-reading-body"]')).toBeNull();
    await fixture.renderComponent(null);
    expect(fixture.host.textContent).toBe('');
  } finally {
    if (originalClipboard) Object.defineProperty(fixture.window.navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(fixture.window.navigator, 'clipboard');
    await fixture.close();
  }
});

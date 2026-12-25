import { afterAll, expect, mock, test } from 'bun:test';
import { installPostReadingDom } from './post-reading-dom';
import { act, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseDocument, withDocumentIds, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { DocumentMentions } from '@rezics/editor/reader';
import * as start from '../.storybook/react-start';
import { receiveThreadPostMentions } from '../src/threads/thread-document-mentions';
import { preparedPostReading } from '../src/stories/community/post-reading-fixtures';
import { m } from '../src/paraglide/messages.js';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const dom = installPostReadingDom();
const { window } = dom;
const { projectPostReading } = await import('../src/threads/post-reference-list');
const { createRoot } = await import('react-dom/client');
const { PostReadingBody, ThreadPostReadingBody } = await import('../src/threads/post-reading-body');
afterAll(async () => {
  await dom.restore();
  mock.restore();
});

const snapshot = (content: DocumentNode[]): DocumentSnapshot =>
  parseDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: withDocumentIds({ type: 'doc', content }),
  });
const link = (text: string, href: string, title?: string): DocumentNode => ({
  type: 'paragraph',
  content: [
    {
      type: 'text',
      text,
      marks: [{ type: 'link', attrs: { href, ...(title ? { title } : {}) } }],
    },
  ],
});
const entryName = (number: number, label: string) => m.post_references_entry({ number, label });

test('one disclosure-aware projection bounds authored occurrences and preserves exact destinations', () => {
  for (const count of [1, 16, 64, 67]) {
    const body = snapshot(Array.from({ length: count }, () => link('same label', 'https://same.example/x?q=1#part')));
    const projection = projectPostReading(body);
    expect(projection.references.eligible).toBe(count);
    expect(projection.references.entries).toHaveLength(Math.min(count, 64));
    expect(projection.references.overflow).toBe(Math.max(0, count - 64));
    expect(new Set(projection.references.entries.map(({ position }) => position)).size).toBe(Math.min(count, 64));
    expect(new Set(projection.references.entries.map(({ href }) => href)).size).toBe(1);
  }

  const hidden = 'The hidden reference label';
  const hiddenHref = 'https://private.example/hidden?token=private#part';
  const body = snapshot([
    link('Contact', 'mailto:reader@example.test?subject=Question%20one'),
    link('A matching display label', 'https://source.example/article?edition=a#quoted'),
    link('A matching display label', 'https://source.example/article?edition=b#quoted'),
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: hidden,
          marks: [{ type: 'link', attrs: { href: hiddenHref, title: 'Hidden title' } }, { type: 'spoiler' }],
        },
      ],
    },
    link('Unsupported scheme', 'javascript:alert(1)'),
    {
      type: 'paragraph',
      content: [
        {
          type: 'mention',
          attrs: { accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000001' },
          marks: [{ type: 'link', attrs: { href: 'https://mention.example/profile' } }],
        },
      ],
    },
    { type: 'image', attrs: { src: 'media-id', alt: 'Image links are outside this list' } },
  ]);
  const projection = projectPostReading(body);
  expect(projection.references.entries.map(({ href }) => href)).toEqual([
    'mailto:reader@example.test?subject=Question%20one',
    'https://source.example/article?edition=a#quoted',
    'https://source.example/article?edition=b#quoted',
  ]);
  expect(projection.references.entries[0]).toMatchObject({ destination: 'email' });
  expect(projection.references.entries[1]).toMatchObject({ destination: 'web' });
  expect(JSON.stringify(projection.references)).not.toContain(hidden);
  expect(JSON.stringify(projection.references)).not.toContain(hiddenHref);
  expect(JSON.stringify(projection.references)).not.toContain('mention.example');
  expect(JSON.stringify(projection.references)).not.toContain('Unsupported scheme');
  expect(projectPostReading(body, new Set([0])).references.eligible).toBe(4);

  const unicode = snapshot([link(`${'漢字é👩🏽‍🚀'.repeat(40)}`, 'https://unicode.example/long')]);
  const label = projectPostReading(unicode).references.entries[0]!.label;
  expect(Array.from(label)).toHaveLength(120);
  expect(label.endsWith('…')).toBe(true);
});

test('script-free reading keeps ordinary safe anchors, authored titles and repeated source targets', () => {
  const body = snapshot([
    link('Literal <img src=x onerror=alert(1)> label', 'https://source.example/a?x=1&y=2#part', 'Authored title'),
    link('Literal <img src=x onerror=alert(1)> label', 'https://source.example/a?x=1&y=2#part', 'Authored title'),
    link('Unsupported link', 'data:text/html,unsafe'),
  ]);
  const html = renderToStaticMarkup(<PostReadingBody document={body} />);
  expect(html).toContain('href="https://source.example/a?x=1&amp;y=2#part"');
  expect(html).toContain('title="Authored title"');
  expect(html).toContain('rel="noopener noreferrer nofollow ugc"');
  expect(html).not.toContain('data:text/html');
  expect(html).not.toContain('<img src=x');
  expect(html).not.toContain('>References</button>');
  const ids = [...html.matchAll(/id="(reading-[^"]+-r-\d+)"/gu)].map((match) => match[1]);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
});

test('a focused reference survives row updates only in its original reading visit', async () => {
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const root = createRoot(container);
  const post = { ...preparedPostReading(1).post, body: snapshot([link('Source', 'https://example.org/story')]) };
  const render = (readerIdentity: object) =>
    act(async () => {
      const mentions = receiveThreadPostMentions({ state: 'current', sources: [], identities: [] }, post, 0);
      root.render(
        <ThreadPostReadingBody
          post={post}
          mentions={mentions}
          readerIdentity={readerIdentity}
          isReaderCurrent={() => true}
        />,
      );
    });
  const reader = {};
  const reference = () => container.querySelector('[data-slot="document-body"] a') as HTMLAnchorElement | null;
  try {
    await render(reader);
    const original = reference()!;
    original.focus();
    await render(reader);
    expect(reference()).toBe(original);
    expect(window.document.activeElement).toBe(original);
    await render({});
    expect(reference()).not.toBeNull();
    expect(original.isConnected).toBe(false);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

async function mountPublishedReader(body: DocumentSnapshot, mentions: DocumentMentions = {}) {
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const root = createRoot(container);
  const initial = preparedPostReading(1).post;
  let replace = (_mentions: DocumentMentions = mentions) => {};
  function Reader() {
    const [visit, setVisit] = useState({ mentions });
    replace = (nextMentions = mentions) => setVisit({ mentions: nextMentions });
    return (
      <>
        <button id="replace-reader" onClick={() => replace()}>
          Replace reader
        </button>
        <ThreadPostReadingBody
          post={{ ...initial, body }}
          mentions={visit.mentions}
          readerIdentity={visit}
          isReaderCurrent={() => true}
        />
      </>
    );
  }
  await act(async () => root.render(<Reader />));
  return {
    window,
    document: window.document,
    container,
    root,
    replace: (nextMentions = mentions) => replace(nextMentions),
    async restore() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

function button(root: ParentNode, name: string) {
  const match = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (element) => element.getAttribute('aria-label') === name || element.textContent?.trim() === name,
  );
  if (!match) throw new Error(`Missing button: ${name}`);
  return match;
}

test('published reader inspects one occurrence, returns without changing its fragment, and retires pending copy feedback', async () => {
  const firstHref = 'https://source.example/first?edition=one#section';
  const secondHref = 'https://source.example/second?edition=two#section';
  const body = snapshot([
    link('Same authored label', firstHref),
    link('Same authored label', secondHref),
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Hidden source',
          marks: [{ type: 'link', attrs: { href: 'https://private.example/hidden' } }, { type: 'spoiler' }],
        },
      ],
    },
  ]);
  const mounted = await mountPublishedReader(body);
  let resolveFirstWrite = () => {};
  const writes: string[] = [];
  Object.defineProperty(mounted.window.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText(value: string) {
        writes.push(value);
        return new Promise<void>((resolve) => {
          resolveFirstWrite = resolve;
        });
      },
    },
  });
  try {
    const originalHash = mounted.window.location.hash;
    const launcher = button(mounted.container, m.post_references_title());
    await act(async () => launcher.click());
    const navigation = mounted.document.querySelector<HTMLElement>(`nav[aria-label="${m.post_references_title()}"]`)!;
    expect(navigation.textContent).not.toContain('Hidden source');
    expect(navigation.textContent).toContain('source.example');
    const rows = Array.from(navigation.querySelectorAll<HTMLButtonElement>('button'));
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      entryName(1, 'Same authored label'),
      entryName(2, 'Same authored label'),
    ]);
    await act(async () => rows[0]!.click());
    const dialog = mounted.document.querySelector<HTMLElement>('[role="dialog"]')!;
    const address = dialog.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(address.value).toBe(firstHref);
    expect(dialog.querySelector<HTMLAnchorElement>('a')?.href).toBe(firstHref);

    await act(async () => button(dialog, m.post_references_copy()).click());
    expect(writes).toEqual([firstHref]);
    expect(dialog.textContent).toContain(m.post_references_copy_pending());
    await act(async () => button(dialog, m.post_references_back()).click());
    const nextRow = mounted.document
      .querySelector<HTMLElement>(`nav[aria-label="${m.post_references_title()}"]`)
      ?.querySelectorAll<HTMLButtonElement>('button')[1];
    await act(async () => nextRow?.click());
    await act(async () => resolveFirstWrite());
    expect(mounted.document.body.textContent).not.toContain(m.post_references_copy_success());
    expect(mounted.document.querySelector('textarea')?.value).toBe(secondHref);

    Object.defineProperty(mounted.window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) },
    });
    const secondDialog = mounted.document.querySelector<HTMLElement>('[role="dialog"]')!;
    await act(async () => button(secondDialog, m.post_references_copy()).click());
    expect(secondDialog.textContent).toContain(m.post_references_copy_denied());
    await act(async () => button(secondDialog, m.post_references_select()).click());
    expect(secondDialog.querySelector('textarea')).toBe(mounted.document.activeElement);
    Object.defineProperty(mounted.window.navigator, 'clipboard', { configurable: true, value: undefined });
    await act(async () => button(secondDialog, m.post_references_copy()).click());
    expect(secondDialog.textContent).toContain(m.post_references_copy_unavailable());
    await act(async () => button(secondDialog, m.post_references_select()).click());
    expect(secondDialog.querySelector('textarea')).toBe(mounted.document.activeElement);

    const secondOccurrenceId = mounted.container.querySelector<HTMLAnchorElement>(`a[href="${secondHref}"]`)!.id;
    await act(async () => button(secondDialog, m.post_references_return()).click());
    const closedDialog = mounted.document.querySelector<HTMLElement>('[role="dialog"]');
    if (closedDialog) {
      await act(async () => closedDialog.dispatchEvent(new mounted.window.Event('transitionend', { bubbles: true })));
    }
    expect(mounted.window.location.hash).toBe(originalHash);
    expect((mounted.document.activeElement as HTMLElement | null)?.getAttribute('id')).toBe(secondOccurrenceId);
    const returnButton = button(mounted.container, m.post_references_return_previous());

    await act(async () => button(mounted.container, m.post_references_title()).click());
    const list = mounted.document.querySelector<HTMLElement>(`nav[aria-label="${m.post_references_title()}"]`)!;
    await act(async () => button(list, entryName(1, 'Same authored label')).click());
    let resolveReplacedWrite = () => {};
    Object.defineProperty(mounted.window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText() {
          return new Promise<void>((resolve) => {
            resolveReplacedWrite = resolve;
          });
        },
      },
    });
    const replacementDialog = mounted.document.querySelector<HTMLElement>('[role="dialog"]')!;
    await act(async () => button(replacementDialog, m.post_references_copy()).click());
    expect(replacementDialog.textContent).toContain(m.post_references_copy_pending());

    await act(async () => {
      mounted.replace();
    });
    await act(async () => resolveReplacedWrite());
    expect(mounted.container.querySelector('textarea')).toBeNull();
    expect(mounted.container.contains(returnButton)).toBe(false);
    expect(mounted.document.body.textContent).not.toContain(m.post_references_copy_success());
  } finally {
    await mounted.restore();
  }
});

test('mounted disclosed mentions follow the current handle and return to the exact occurrence and cursor', async () => {
  const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
  const hiddenId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const body = snapshot([
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Before ' },
        { type: 'mention', attrs: { accountId } },
        { type: 'mention', attrs: { accountId: hiddenId }, marks: [{ type: 'spoiler' }] },
        {
          type: 'text',
          text: ' ordinary source ',
          marks: [{ type: 'link', attrs: { href: 'https://source.example/' } }],
        },
        { type: 'mention', attrs: { accountId } },
        { type: 'text', text: ' after' },
      ],
    },
  ]);
  const mounted = await mountPublishedReader(body, {
    [accountId]: { handle: 'current_handle' },
    [hiddenId]: { handle: 'hidden_handle' },
  });
  try {
    mounted.window.history.replaceState(null, '', '/en/threads/original/title?cursor=exact-page#post-retained');
    const originalAddress = mounted.window.location.href;
    const source = mounted.container.querySelector<HTMLElement>('[data-slot="document-body"]')!;
    const occurrence = source.querySelectorAll<HTMLAnchorElement>('a[href="/en/@current_handle"]')[1]!;
    await act(async () => button(mounted.container, m.post_references_title()).click());
    const navigation = mounted.document.querySelector<HTMLElement>(`nav[aria-label="${m.post_references_title()}"]`)!;
    expect(navigation.textContent).not.toContain('hidden_handle');
    expect(navigation.querySelectorAll('li')).toHaveLength(3);
    await act(async () => button(navigation, entryName(3, '@current_handle')).click());
    const dialog = mounted.document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.querySelector('textarea')?.value).toBe('/en/@current_handle');
    expect(dialog.querySelector('a')?.getAttribute('href')).toBe('/en/@current_handle');
    await act(async () => button(dialog, m.post_references_return()).click());
    const closing = mounted.document.querySelector<HTMLElement>('[role="dialog"]');
    if (closing)
      await act(async () => closing.dispatchEvent(new mounted.window.Event('transitionend', { bubbles: true })));
    expect(mounted.document.activeElement?.getAttribute('id')).toBe(occurrence.id);
    expect(mounted.window.location.href).toBe(originalAddress);
    expect(source.textContent).toContain('Before ');
    expect(source.textContent).toContain(' after');
    await act(async () => mounted.replace({}));
    expect(mounted.container.textContent).not.toContain('current_handle');
    expect(mounted.container.querySelector('a[href="/en/@current_handle"]')).toBeNull();
    expect(mounted.container.textContent).toContain('Before @');
    expect(mounted.window.location.href).toBe(originalAddress);
  } finally {
    await mounted.restore();
  }
});

import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, createElement } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText, type DocumentSnapshot } from '@rezics/document';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
afterAll(() => mock.restore());

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const ownId = id(1);
const foreignId = id(2);
const copiedId = id(3);
const key = id(4);
const threadId = id(5);
const scope = { placeId: PAGE_GLOBAL_CONTEXT, subjectId: id(6) };
type Command = { body: DocumentSnapshot; mediaIds: string[]; idempotencyKey: string };

test('a copied image binds to the new discussion or edited post without reclaiming an owned image', async () => {
  const dom = installPostReadingDom();
  const globals = { HTMLInputElement: dom.window.HTMLInputElement, HTMLFormElement: dom.window.HTMLFormElement };
  const prior = new Map(Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const [name, value] of Object.entries(globals))
    Object.defineProperty(globalThis, name, { configurable: true, value });

  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
  const { PostComposer, InlinePostEditor } = await import('../src/threads/composer');
  const { sessionQuery } = await import('../src/session/query');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
  const upload = await import('../src/threads/upload');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document });
  const locale = getLocale();
  setLocale('ja', { reload: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: id(7), csrfToken: 'writer-session' });
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const waitFor = async (ready: () => boolean) => {
    for (let n = 0; n < 180 && !ready(); n++)
      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 10));
      });
    expect(ready()).toBe(true);
  };
  const reads: string[] = [];
  const fetcher = spyOn(globalThis, 'fetch').mockImplementation((async (input, init) => {
    reads.push(String(input));
    if (String(input) !== `/media/${foreignId}/original` || init?.credentials !== 'same-origin')
      throw new Error('Unexpected media read');
    return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } });
  }) as typeof fetch);
  const targets: unknown[] = [];
  let release: () => void;
  const uploaded = spyOn(upload, 'uploadReplyImage').mockImplementation(async (target) => {
    targets.push(target);
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return { src: copiedId, width: 1, height: 1 };
  });
  try {
    for (const opening of [true, false]) {
      const text = fromPlainText('Keep this paragraph.', 'blocks');
      const initialBody: DocumentSnapshot = opening
        ? text
        : {
            ...text,
            doc: {
              ...text.doc,
              content: [
                { type: 'image', attrs: { id: 'owned-image', src: ownId, alt: 'Existing chart' } },
                { type: 'video', attrs: { id: 'clip', reference: { subjectId: id(10) }, conceal: true } },
                ...text.doc.content!,
              ],
            },
          };
      const commands: Command[] = [];
      const onSubmit = async (command: Command) => {
        commands.push(structuredClone(command));
        return { ok: false, reason: 'forbidden' } as const;
      };
      const common = { initialBody, onSubmit, onSuccess: () => {} };
      const route = createRootRoute({
        component: () =>
          opening
            ? createElement(PostComposer, {
                ...common,
                initialKey: key,
                titleRequired: true,
                openingScope: scope,
                localDraft: false,
                slowModeAdvice: { state: 'unavailable', retryable: true },
              })
            : createElement(InlinePostEditor, {
                ...common,
                idempotencyKey: key,
                revisionId: id(8),
                containerId: threadId,
                initialMediaIds: [ownId],
                onCancel: () => {},
              }),
      });
      const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
      await router.load();
      await act(async () => {
        root.render(createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router })));
      });
      const editor = () => host.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
      await waitFor(() => !!editor());
      if (opening) {
        expect(host.querySelector(`[role="toolbar"][aria-label="${m.editor_toolbar()}"]`)).not.toBeNull();
        await act(async () => user.type(host.querySelector('#thread-title')!, '読書ノート'));
      }
      const submit = () =>
        [...host.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === (opening ? m.thread_write_send() : m.thread_edit_save()),
        )!;
      await act(async () => {
        await user.click(editor()!);
        await user.keyboard('{Control>}{End}{/Control}');
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: {
            files: [],
            items: [],
            types: ['text/html'],
            getData: (type: string) => (type === 'text/html' ? `<img src="/media/${foreignId}" alt="引用図">` : ''),
          },
        });
        editor()!.dispatchEvent(event);
      });
      await waitFor(() => targets.length > 0);
      expect(submit().disabled).toBe(true);
      expect(commands).toHaveLength(0);
      await act(async () => release());
      await waitFor(() => !submit().disabled);
      await act(async () => user.click(submit()));
      expect(commands).toHaveLength(1);
      const command = commands[0]!;
      expect(command.idempotencyKey).toBe(key);
      if (opening) expect(command).toMatchObject({ title: '読書ノート' });
      else expect(command).toMatchObject({ revisionId: id(8) });
      expect(command.mediaIds.toSorted()).toEqual(opening ? [copiedId] : [ownId, copiedId]);
      expect(upload.imageSources(command.body).toSorted()).toEqual(command.mediaIds.toSorted());
      if (!opening) {
        expect(command.body.doc.content?.find((node) => node.type === 'video')?.attrs?.reference).toEqual({
          subjectId: id(10),
        });
        expect(command.mediaIds).not.toContain(id(10));
      }
      const serialized = JSON.stringify(command.body);
      expect(serialized).toContain('引用図');
      expect(serialized).toContain('Keep this paragraph.');
      expect(serialized).not.toContain(foreignId);
      if (!opening) expect(serialized).toContain('Existing chart');
      expect(reads.splice(0)).toEqual([`/media/${foreignId}/original`]);
      expect(targets.splice(0)).toEqual([opening ? { newThread: { ...scope, idempotencyKey: key } } : threadId]);
      await act(async () => root.render(null));
    }
  } finally {
    await act(async () => root.unmount());
    client.clear();
    fetcher.mockRestore();
    uploaded.mockRestore();
    setLocale(locale, { reload: false });
    for (const [name, descriptor] of prior)
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    await dom.restore();
  }
});

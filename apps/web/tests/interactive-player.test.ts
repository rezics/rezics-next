import { expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import { openInteractiveFrame, type InteractiveState } from '../src/interactive/frame';
import { sessionQueryKey, subscribeBrowserSession } from '../src/reader/lifetime/index';
import { installWindowGlobals } from './support/dom-globals';

test('a new Post or reader retires the sandbox, including a late response for the previous reader', async () => {
  const page = new Window({
    url: 'https://reader.example.com/en/threads',
    settings: { enableIframePageLoading: true },
  });
  const restore = installWindowGlobals(page, ['window', 'document'], { restoreAlso: ['fetch'] });
  const client = new QueryClient();
  const session = { state: 'signed-in', subject: 'reader', csrfToken: 'first' };
  client.setQueryData(sessionQueryKey, session);
  const unmount = subscribeBrowserSession(client, () => {}, undefined, true);
  const stage = document.createElement('div');
  const preview = document.createElement('div');
  document.body.append(stage, preview);
  const read = {
    purpose: 'read',
    threadId: crypto.randomUUID(),
    postId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
  } as const;
  const received = Promise.withResolvers<HTMLFormElement>();
  const pending = Promise.withResolvers<Response>();
  const waiting = Promise.withResolvers<AbortSignal>();
  const proof = { action: 'https://renderer.example.net/launch', ticket: 'A'.repeat(43) };
  const states: InteractiveState[] = [];
  const previewStates: InteractiveState[] = [];
  let submissions = 0;
  let first: Request | undefined;
  const submit = page.HTMLFormElement.prototype.submit;
  page.HTMLFormElement.prototype.submit = function () {
    submissions++;
    received.resolve(this as unknown as HTMLFormElement);
  };
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!first) {
      first = new Request(new URL(url, page.location.href), init);
      return Response.json(proof);
    }
    waiting.resolve(init.signal!);
    return pending.promise;
  }) as typeof fetch;
  try {
    openInteractiveFrame(stage, read, 'Discussion', (state) => states.push(state));
    const form = await received.promise;
    const frame = stage.querySelector('iframe')!;
    expect(first!.headers.get('x-csrf-token')).toBe('first');
    expect(await first!.json()).toEqual(read);
    expect(form.action).toBe(proof.action);
    expect(form.method.toLowerCase()).toBe('post');
    expect(form.target).toBe(frame.name);
    expect(form.elements).toHaveLength(1);
    expect(form.querySelector<HTMLInputElement>('[name=ticket]')!.value).toBe(proof.ticket);
    expect(form.isConnected).toBe(false);
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.hasAttribute('src')).toBe(false);
    const ready = (visit: string) =>
      window.dispatchEvent(
        new window.MessageEvent('message', {
          source: frame.contentWindow,
          origin: 'null',
          data: { type: 'rezics.interactive.ready', visit },
        }),
      );
    ready('retired');
    expect(states).toEqual(['loading']);
    ready(frame.name);
    expect(states).toEqual(['loading', 'ready']);

    openInteractiveFrame(preview, { purpose: 'author', packageVersionId: crypto.randomUUID() }, 'Preview', (state) =>
      previewStates.push(state),
    );
    const signal = await waiting.promise;
    expect(frame.isConnected).toBe(false);
    expect(states.at(-1)).toBe('idle');
    client.setQueryData(sessionQueryKey, { ...session, csrfToken: 'new' });
    client.setQueryData(sessionQueryKey, session);
    pending.resolve(Response.json(proof));
    await Bun.sleep(0);
    expect(signal.aborted).toBe(true);
    expect(previewStates).toEqual(['loading', 'idle']);
    expect(preview.querySelector('iframe')).toBeNull();
    expect(submissions).toBe(1);
  } finally {
    page.HTMLFormElement.prototype.submit = submit;
    unmount();
    client.clear();
    restore();
    await page.happyDOM.close();
  }
});

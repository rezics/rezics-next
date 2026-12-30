import { expect, test, vi } from 'bun:test';
import { createPresenceClient } from '../src/presence/client';

test('a tab drops a hidden snapshot and rejects late data from a retired login', async () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const tab = new EventTarget();
  const requests: { path: string; body: { sequence: number; clientId: string }; signal: AbortSignal }[] = [];
  const streams: ReadableStreamDefaultController<Uint8Array>[] = [];
  const properties: (() => void)[] = [];
  function install(name: string, value: unknown) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    properties.push(() => {
      if (old) Object.defineProperty(globalThis, name, old);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  vi.useFakeTimers();
  let stop: (() => void) | undefined;
  try {
    install('window', tab);
    install('document', page);
    install('navigator', { onLine: true });
    install('fetch', async (path: string, { body, signal }: { body: string; signal: AbortSignal }) => {
      requests.push({ path, body: JSON.parse(body), signal });
      if (!path.endsWith('/stream')) return Response.json({ ok: true });
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            streams.push(controller);
            signal.addEventListener('abort', () => controller.close(), { once: true });
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      );
    });
    let current = true;
    const client = createPresenceClient('reader', 'csrf', () => current);
    const key = JSON.stringify({ accountId: 'other', kind: 'account' });
    const emit = (index: number) => {
      const data = 'data: {"kind":"snapshot","data":{"views":[{"users":[],"online":true}]}}\n\n';
      for (const part of [data.slice(0, 8), data.slice(8)]) streams[index]!.enqueue(new TextEncoder().encode(part));
    };
    const visible = Promise.withResolvers<void>();
    const listener = vi.fn(() => visible.resolve());
    const unwatch = client.watch(key, listener);
    const second = client.watch(key, () => {});
    stop = client.start();
    vi.advanceTimersByTime(200);
    expect(streams).toHaveLength(1);
    emit(0);
    await visible.promise;
    expect(client.view(key)?.online).toBe(true);
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(client.view(key)).toBeUndefined();
    expect(requests[1]?.signal.aborted).toBe(true);
    expect(requests[2]?.path).toBe('/api/presence/leave');
    expect(requests[2]?.body).toEqual({ clientId: requests[0]!.body.clientId, sequence: 2 });
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(200);
    expect(streams).toHaveLength(2);
    current = false;
    emit(1);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(client.view(key)).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(2);
    second();
    unwatch();
  } finally {
    stop?.();
    for (const restore of properties.reverse()) restore();
    vi.useRealTimers();
  }
});

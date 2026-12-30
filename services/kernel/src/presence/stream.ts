import type { PresenceEvent } from '@rezics/operations/presence';
import type { Reading } from './service.ts';
import type { PresenceStore } from './store.ts';

type Notice = 'inbox' | 'message' | 'privacy';
type Change = (notice?: Notice, channel?: string) => void;
type Delivery = Reading & { messaging: boolean };
const encoder = new TextEncoder();
const maxConnections = 2048;

/** This index belongs to one listening process. A wake only schedules fresh, authorized work. */
export function presenceStreams(store: Pick<PresenceStore, 'subscribe' | 'shutdown'>) {
  const subscribers = new Map<string, Set<Change>>();
  let size = 0;
  let unsubscribe: (() => void) | undefined;
  function dispatch(channel: string) {
    const kind = channel.split(':', 1)[0];
    const notice = kind === 'inbox' || kind === 'message' || kind === 'privacy' ? kind : undefined;
    for (const change of subscribers.get(channel) ?? []) change(notice, channel);
  }
  function register(channels: Set<string>, change: Change) {
    for (const channel of channels) {
      let subscribersForChannel = subscribers.get(channel);
      if (!subscribersForChannel) subscribers.set(channel, (subscribersForChannel = new Set()));
      subscribersForChannel.add(change);
    }
    return () => {
      for (const channel of channels) {
        const set = subscribers.get(channel);
        set?.delete(change);
        if (!set?.size) subscribers.delete(channel);
      }
    };
  }
  function open(accountId: string, signal: AbortSignal, initial: Delivery, read: () => Promise<Delivery>) {
    if (store.shutdown) signal = AbortSignal.any([signal, store.shutdown]);
    const personal = 'inbox:' + accountId;
    if (size >= maxConnections || (subscribers.get(personal)?.size ?? 0) >= 8 || signal.aborted) return;
    unsubscribe ??= store.subscribe(dispatch);
    size++;
    let end: (cancel?: boolean) => void;
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          let closed = false;
          let last = '';
          let release: (() => void) | undefined;
          let refresh: ReturnType<typeof setTimeout> | undefined;
          let busy = false;
          let dirty = false;
          let pending = new Set<Notice>();
          const age = setTimeout(() => end(), 55000);
          const ping = setInterval(() => send({ kind: 'ready' }), 10000);
          const abort = () => end();
          const tick = setInterval(() => {
            if (initial.snapshot.views.length) change();
          }, 15000);
          end = (cancel = false) => {
            clearInterval(ping);
            if (closed) return;
            closed = true;
            clearTimeout(age);
            clearInterval(tick);
            clearTimeout(refresh);
            signal.removeEventListener('abort', abort);
            release?.();
            if (--size === 0) {
              unsubscribe?.();
              unsubscribe = undefined;
            }
            if (!cancel) controller.close();
          };
          function send(event: PresenceEvent) {
            if (closed) return;
            if ((controller.desiredSize ?? 0) <= 0) {
              end();
              return;
            }
            controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'));
          }
          function replace({ snapshot, channels, messaging }: Delivery, notices: Set<Notice>) {
            release?.();
            channels.add(personal);
            channels.add('privacy:' + accountId);
            if (messaging) channels.add('message:' + accountId);
            release = register(channels, change);
            const value = JSON.stringify(snapshot);
            if (value !== last) {
              send({ kind: 'snapshot', data: snapshot });
              last = value;
            }
            for (const kind of notices) if (kind !== 'message' || messaging) send({ kind });
          }
          function change(notice?: Notice, channel?: string) {
            if (closed) return;
            // A peer's privacy change can invalidate their name. Only wake the owner's settings editor.
            if (notice && channel === notice + ':' + accountId) pending.add(notice);
            dirty = true;
            if (busy || refresh) return;
            refresh = setTimeout(flush, 300);
          }
          async function flush() {
            refresh = undefined;
            busy = true;
            dirty = false;
            const notices = pending;
            pending = new Set();
            try {
              const reading = await read();
              if (!closed) replace(reading, notices);
            } catch {
              end();
            } finally {
              busy = false;
              if (dirty) change();
            }
          }
          signal.addEventListener('abort', abort, { once: true });
          replace(initial, pending);
        },
        cancel() {
          end(true);
        },
      },
      { highWaterMark: 8 },
    );
    return new Response(body, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'private, no-store, no-transform',
        'x-accel-buffering': 'no',
      },
    });
  }
  return { open, dispatch };
}

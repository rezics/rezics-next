import { Client } from 'pg';
import { createRedisPresenceStore } from './redis.ts';
import type { PresenceStore } from './store.ts';

/** Worker-created Inbox notices commit in PostgreSQL. One dedicated socket per active
 * listener delivers post-commit hints to local streams without holding a request checkout. */
export function createLivePresenceStore(redisUrl: string, databaseUrl: string): PresenceStore {
  const lifetime = new AbortController();
  const store = createRedisPresenceStore(redisUrl);
  const callbacks = new Set<(channel: string) => void>();
  let socket: Client | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  let backoff = 1000;
  function dispatch(channel: string) {
    for (const callback of callbacks) callback(channel);
  }
  function stop() {
    clearTimeout(timer);
    const db = socket;
    socket = undefined;
    void db?.end().catch(() => {});
  }
  function retire() {
    clearTimeout(idle);
    unsubscribe?.();
    unsubscribe = undefined;
    stop();
  }
  function listen() {
    if (socket || !callbacks.size) return;
    const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 2500, keepAlive: true });
    socket = client;
    const retry = () => {
      if (socket !== client) return;
      stop();
      timer = setTimeout(listen, backoff);
      timer.unref();
      backoff = Math.min(backoff * 2, 30000);
    };
    client.on('error', retry);
    client.on('end', retry);
    client.on('notification', ({ channel, payload }) => {
      if (socket !== client || channel !== 'rezics_inbox_change' || !payload || !/^[0-9a-f-]{36}$/.test(payload))
        return;
      dispatch('inbox:' + payload);
    });
    void client
      .connect()
      .then(() => client.query('LISTEN rezics_inbox_change'))
      .then(() => {
        backoff = 1000;
      })
      .catch(retry);
  }
  return {
    ...store,
    shutdown: lifetime.signal,
    subscribe(callback) {
      clearTimeout(idle);
      unsubscribe ??= store.subscribe(dispatch);
      callbacks.add(callback);
      if (callbacks.size === 1) listen();
      return () => {
        callbacks.delete(callback);
        // A route change or scrolling past a Post replaces the tab's SSE request.
        // Keep both subscriptions warm across this short gap on a quiet listener.
        if (!callbacks.size && !lifetime.signal.aborted) {
          idle = setTimeout(retire, 30000);
          idle.unref();
        }
      };
    },
    close() {
      lifetime.abort();
      callbacks.clear();
      retire();
      store.close();
    },
  };
}

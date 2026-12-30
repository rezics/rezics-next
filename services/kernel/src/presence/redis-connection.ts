import { RedisClient } from 'bun';
import { presenceTopic } from './redis-scripts.ts';

const timeoutMs = 750;
const options = { connectionTimeout: 400, autoReconnect: false, enableOfflineQueue: false };

// Every socket belongs to one Kernel listener. A timeout closes it to discard even a half-open command.
// Never leave heartbeats queued to replay when Redis recovers.
async function bounded<T>(client: RedisClient, operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Presence deadline'));
          client.close();
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function presenceConnections(url: string) {
  const listeners = new Set<(channel: string) => void>();
  let closed = false;
  let operations = 0;
  let session: { client: RedisClient; ready: Promise<void> } | undefined;
  let subscriber: RedisClient | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let retryMs = 500;
  let probe: ReturnType<typeof setInterval> | undefined;
  let resumeAt = 0;

  function deliver(message: string) {
    if (closed || !/^[a-z0-9:-]{1,100}$/.test(message)) return;
    for (const listener of listeners) {
      try {
        listener(message);
      } catch {
        // A retired stream must not interrupt other readers.
      }
    }
  }

  function disconnectSubscriber() {
    clearTimeout(retry);
    clearInterval(probe);
    const previous = subscriber;
    subscriber = undefined;
    previous?.close();
  }

  async function connectSubscriber() {
    if (closed || subscriber || !listeners.size) return;
    let client: RedisClient | undefined;
    const reconnect = () => {
      if (closed || !listeners.size || client !== subscriber) return;
      disconnectSubscriber();
      retry = setTimeout(connectSubscriber, retryMs);
      retry.unref();
      retryMs = Math.min(15_000, retryMs * 2);
    };
    try {
      client = new RedisClient(url, options);
      subscriber = client;
      client.onclose = reconnect;
      await bounded(client, client.connect());
      if (client !== subscriber) return;
      await bounded(client, client.subscribe(presenceTopic, deliver));
      if (client !== subscriber) return;
      retryMs = 500;
      const socket = client;
      probe = setInterval(() => {
        void bounded(socket, socket.ping()).catch(reconnect);
      }, 20_000);
      probe.unref();
    } catch {
      reconnect();
    }
  }

  function open() {
    const client = new RedisClient(url, options);
    client.onclose = () => {
      if (client !== session?.client) return;
      session = undefined;
      resumeAt = performance.now() + 500;
    };
    return { client, ready: client.connect() };
  }

  return {
    async run<T>(execute: (client: RedisClient) => Promise<T>): Promise<T> {
      if (closed || operations >= 256 || performance.now() < resumeAt) throw new Error('Presence unavailable');
      operations++;
      let current: typeof session;
      try {
        current = session ??= open();
        const { client, ready } = current;
        return await bounded(
          client,
          ready.then(() => execute(client)),
        );
      } catch {
        // Keep connection strings, credentials and channel payloads out of diagnostics.
        if (session && session === current && !session.client.connected) {
          const failed = session;
          session = undefined;
          resumeAt = performance.now() + 500;
          failed.client.close();
        }
        throw new Error('Presence unavailable');
      } finally {
        operations--;
      }
    },
    subscribe(listener: (channel: string) => void) {
      if (closed) throw new Error('Presence closed');
      listeners.add(listener);
      if (listeners.size === 1) void connectSubscriber();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) disconnectSubscriber();
      };
    },
    close() {
      closed = true;
      listeners.clear();
      disconnectSubscriber();
      session?.client.close();
      session = undefined;
    },
  };
}

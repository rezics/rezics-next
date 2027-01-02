import { presenceConnections } from './redis-connection.ts';
import {
  changeInvitation,
  commitActor,
  deadlines,
  dueScopes,
  expireScopes,
  presenceTopic,
  readActor,
  readScopes,
  scopePrefix,
  spendBudget,
} from './redis-scripts.ts';
import { nextActor } from './redis-state.ts';
import type { PresenceStore, PresenceWrite } from './store.ts';

function key(channel: string) {
  if (channel.length > 100 || !/^[a-z0-9:-]+$/.test(channel)) throw new Error('Invalid Presence channel');
  return scopePrefix + channel;
}

export function createRedisPresenceStore(url: string): PresenceStore {
  const connections = presenceConnections(url);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  // Use small batches, including after a long outage. A snapshot independently excludes expired scores.
  async function drain() {
    let delay = 750;
    try {
      const processed = await connections.run(async (redis) => {
        const due = await dueScopes(redis, [deadlines]);
        if (!due.length) return 0;
        return expireScopes(redis, [deadlines, ...due]);
      });
      if (processed === 48) delay = 25;
    } catch {
      delay = 3_000;
    }
    if (!closed) {
      timer = setTimeout(drain, delay);
      timer.unref();
    }
  }
  timer = setTimeout(drain, 750);
  timer.unref();

  async function update(accountId: string, version: number, write?: PresenceWrite) {
    if (
      write &&
      (write.leases.length > 10 ||
        write.leases.some(({ ttlMs }) => !Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > 120_000))
    )
      throw new Error('Invalid Presence lease');
    const actor = 'rezics:presence:actor:' + accountId;
    await connections.run(async (redis) => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const [now, raw] = await readActor(redis, [actor]);
        const next = nextActor(raw || null, now, version, write);
        if (!next) return;
        const scopes = Array.from(next.changes.keys(), key);
        const args = [raw, next.serialized, accountId, ...next.changes.values()];
        if (await commitActor(redis, [actor, deadlines, ...scopes], args)) return;
      }
      throw new Error('Presence contention');
    });
  }

  return {
    invitation(conversationId, change) {
      return connections.run((redis) =>
        changeInvitation(
          redis,
          ['rezics:presence:play:' + conversationId],
          change ? ['change', change.expected, change.kind, change.next] : ['read'],
        ),
      );
    },
    spend(accountId, maximum, seconds) {
      return connections.run((redis) =>
        spendBudget(redis, ['rezics:presence:budget:' + accountId], [maximum, seconds * 1000]),
      );
    },
    replace: (input) => update(input.accountId, input.version, input),
    revoke: (accountId, version) => update(accountId, version),
    async snapshot(requests) {
      if (requests.length > 56) throw new Error('Presence snapshot limit');
      if (!requests.length) return [];
      const scopes = requests.map(({ channel }) => key(channel));
      const modes = requests.map(({ channel, mode }) => (/^realm:|^view:/.test(channel) ? 'count' : mode));
      const rows = await connections.run((redis) => readScopes(redis, scopes, modes));
      return rows.map(([count, accountIds]) => ({ count, accountIds }));
    },
    subscribe: connections.subscribe,
    async publish(channels) {
      if (channels.length > 128) throw new Error('Presence publish limit');
      await connections.run(async (redis) => {
        await Promise.all(
          Array.from(new Set(channels), (channel) => {
            key(channel);
            return redis.publish(presenceTopic, channel);
          }),
        );
      });
    },
    close() {
      closed = true;
      clearTimeout(timer);
      connections.close();
    },
  };
}

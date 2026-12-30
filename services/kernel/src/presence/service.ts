import type {
  PresenceHeartbeat,
  PresencePreferences,
  PresenceSnapshot,
  PresenceTopic,
  PresenceView,
} from '@rezics/operations/presence';
import type { CandidateSet, PresenceAuthority, PresenceReader, TopicAccess } from './ports.ts';
import type { PresenceLease, PresenceRequest, PresenceResult, PresenceStore } from './store.ts';

import { selectPresenceTopics } from '@rezics/operations/presence-policy';

export function validSelection(topics: readonly PresenceTopic[]) {
  return selectPresenceTopics(topics).length === topics.length;
}

export function leasesFor(
  accountId: string,
  { activities }: PresenceHeartbeat,
  access: readonly (TopicAccess | null)[],
  prefs: PresencePreferences,
) {
  const leases = new Map<string, number>();
  if (!prefs.invisible)
    activities.forEach((activity, i) => {
      const grant = access[i];
      if (!grant) return;
      switch (activity.kind) {
        case 'online':
          if (prefs.visibility !== 'nobody') {
            leases.set('online:' + accountId, 90000);
            leases.set('recent:' + accountId, 120000);
          }
          break;
        case 'realm.active':
          if (prefs.statistics) leases.set('realm:' + activity.realmId, 120000);
          break;
        case 'thread.viewing':
          if (prefs.statistics) {
            leases.set('view:' + activity.threadId, 90000);
            if (grant.realmId) leases.set('realm:' + grant.realmId, 120000);
          }
          break;
        case 'thread.replying':
          if (prefs.replying) {
            leases.set('reply:' + activity.threadId, 15000);
            if (activity.parentId) leases.set('reply:' + activity.threadId + ':' + activity.parentId, 15000);
          }
          break;
        case 'post.editing':
          if (prefs.editing) leases.set('edit:' + activity.postId, 30000);
          break;
        case 'conversation.typing':
          if (prefs.typing) leases.set('typing:' + activity.membershipId, 8000);
          break;
      }
    });
  return Array.from(leases, ([channel, ttlMs]): PresenceLease => ({ channel, ttlMs }));
}

function channels(topic: PresenceTopic, grant: TopicAccess): PresenceRequest[] {
  switch (topic.kind) {
    case 'account':
      return [
        { channel: 'online:' + topic.accountId, mode: 'exists' },
        { channel: 'recent:' + topic.accountId, mode: 'exists' },
      ];
    case 'thread.viewing':
      return [{ channel: 'view:' + topic.threadId, mode: 'count' }];
    case 'realm.active':
      return [{ channel: 'realm:' + topic.realmId, mode: 'count' }];
    case 'thread.replying':
      return [{ channel: 'reply:' + topic.threadId + (topic.parentId ? ':' + topic.parentId : ''), mode: 'sample' }];
    case 'post.editing':
      return [{ channel: 'edit:' + topic.postId, mode: 'sample' }];
    case 'conversation.typing':
      return (grant.members ?? []).map((m) => ({ channel: 'typing:' + m.membershipId, mode: 'exists' }));
  }
}

function candidates(topic: PresenceTopic, grant: TopicAccess, rows: readonly PresenceResult[]) {
  switch (topic.kind) {
    case 'account':
      return [topic.accountId];
    case 'conversation.typing':
      return (grant.members ?? []).flatMap((m, index) => (rows[index]?.count ? [m.accountId] : []));
    default:
      return rows[0]?.accountIds ?? [];
  }
}

export type Reading = { snapshot: PresenceSnapshot; channels: Set<string> };

export async function readPresence(
  store: Pick<PresenceStore, 'snapshot'>,
  auth: Pick<PresenceAuthority, 'read' | 'disclose'>,
  reader: PresenceReader,
  topics: readonly PresenceTopic[],
): Promise<Reading> {
  const granted = await auth.read(reader, topics);
  const requests: PresenceRequest[] = [];
  const watch = new Set<string>();
  const plans = topics.map((topic, index) => {
    const grant = granted[index];
    if (!grant) return;
    const offset = requests.length;
    const scopes = channels(topic, grant);
    if (topic.kind === 'thread.viewing') watch.add('thread:' + topic.threadId);
    for (const item of scopes) if (item.mode !== 'count') watch.add(item.channel);
    requests.push(...scopes);
    return { offset, end: requests.length, grant };
  });
  const rows = await store.snapshot(requests);
  if (rows.length !== requests.length) throw new Error('Incomplete Presence read');
  const views: (PresenceView | null)[] = topics.map(() => null);
  const sets: CandidateSet[] = [];
  const slots: number[] = [];
  let remaining = 64;
  // Spend the disclosure bound on explicit profiles and the summary before individual Post previews.
  const order = topics.map((topic, i) => ({
    i,
    topic,
    rank: topic.kind === 'account' ? 0 : topic.kind === 'thread.replying' && !topic.parentId ? 1 : 2,
  }));
  for (const { i, topic } of order.sort((a, b) => a.rank - b.rank)) {
    const plan = plans[i];
    if (!plan) continue;
    const { offset, end, grant } = plan;
    const result = rows.slice(offset, end);
    if (topic.kind === 'realm.active' || topic.kind === 'thread.viewing') {
      views[i] = {
        users: [],
        count: result[0]!.count,
        ...(grant.latestPostAt ? { latestPostAt: grant.latestPostAt } : {}),
        ...(grant.latestPostId === undefined ? {} : { latestPostId: grant.latestPostId }),
      };
      continue;
    }
    const ids = candidates(topic, grant, result)
      .filter((id) => id !== reader.actor.accountId)
      .slice(0, remaining);
    if (ids.length === 0) continue;
    remaining -= ids.length;
    sets.push({ topic, accountIds: ids, ...(grant.members ? { members: grant.members } : {}) });
    slots.push(i);
  }
  const shown = sets.length ? await auth.disclose(reader, sets) : [];
  for (const [n, i] of slots.entries()) {
    const users = shown[n];
    if (!users?.length) continue;
    for (const user of users.slice(0, 3)) watch.add('privacy:' + user.accountId);
    if (topics[i]!.kind === 'account') {
      const offset = plans[i]!.offset;
      const online = !!rows[offset]!.count;
      views[i] = { users: [], online, recent: !online && !!rows[offset + 1]!.count };
    } else {
      // Never disclose raw cardinality or a hidden person's contribution to "+N".
      views[i] = { users: users.slice(0, 3), count: users.length };
    }
  }
  return { snapshot: { views }, channels: watch };
}

import type { PresenceActivity, PresenceTopic, PresenceUser } from '@rezics/operations/presence';
import { admitGroup, PlatformClosedError } from '../access/gates/admission.ts';
import { readExplicitExposureGrant } from '../access/index.ts';
import { presenceFollowTargets, readPresenceAccounts } from '../access/presence.ts';
import { readRealmIdentity } from '../community/realm.ts';
import { readPresenceThread } from '../content/presence.ts';
import { ContentNotFoundError, type ContentReadDependencies } from '../content/reads.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { mutualFollowAudience } from '../library/followed-accounts.ts';
import { MessagingStore } from '../messaging/store.ts';
import { MessagingError, MESSAGING_GATE } from '../messaging/contract.ts';
import { activeTypingRoster } from '../messaging/presence.ts';
import { routeOf } from '../route/route.ts';
import type { CandidateSet, PresenceAuthority, PresenceReader, TopicAccess } from './ports.ts';
import { preferenceState, presencePreferences, requireReader } from './preferences.ts';

type Scope = PresenceActivity | PresenceTopic;
type Thread = Awaited<ReturnType<typeof readPresenceThread>>;

async function concealed<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (
      error instanceof PlatformClosedError ||
      error instanceof ContentNotFoundError ||
      (error instanceof ProblemError && ['forbidden', 'not_found', 'platform_closed'].includes(error.code))
    )
      return null;
    throw error;
  }
}

async function threadFor(
  deps: ContentReadDependencies,
  reader: PresenceReader,
  topics: readonly Scope[],
  includeLatest: boolean,
) {
  const references = topics.filter((topic) => 'threadId' in topic);
  const threadId = references[0]?.threadId;
  if (!threadId || references.some((topic) => topic.threadId !== threadId)) return null;
  const postIds = references.flatMap((topic) =>
    topic.kind === 'post.editing'
      ? [topic.postId]
      : topic.kind === 'thread.replying' && topic.parentId
        ? [topic.parentId]
        : [],
  );
  return concealed(() =>
    readPresenceThread(
      deps,
      reader,
      threadId,
      postIds,
      includeLatest && references.some((topic) => topic.kind === 'thread.viewing'),
    ),
  );
}

async function admitted(deps: ContentReadDependencies, reader: PresenceReader, group: string, clientAction: string) {
  if (!reader.actor.scopes.includes(clientAction)) return false;
  return concealed(async () => {
    await admitGroup({
      pool: deps.pool,
      access: () => deps.access,
      clock: deps.clock,
      deadline: reader.deadline,
      actor: reader.actor,
      group,
      clientAction,
    });
    return true;
  });
}

/** Read current identities, masks, reciprocal follows and membership tenures
 * together. No personal settings or raw relationship rows leave this adapter. */
async function audience(
  deps: ContentReadDependencies,
  reader: PresenceReader,
  topics: readonly Scope[],
  publishing: boolean,
  sampled: readonly string[] = [],
) {
  const viewer = reader.actor.accountId;
  const profiles = new Set(topics.flatMap((t) => (t.kind === 'account' ? [t.accountId] : [])));
  const conversations = topics.filter((topic) => topic.kind === 'conversation.typing');
  const conversation = conversations.length === 1 ? conversations[0] : undefined;
  const canUseMutual = profiles.size > 0 && (await admitted(deps, reader, 'personal_library', 'follow:list'));
  const typing =
    conversation && (await admitted(deps, reader, MESSAGING_GATE, publishing ? 'account:update' : 'account:read'));
  const ids = [...new Set([...profiles, ...sampled])].filter((id) => id !== viewer && routeOf(id) !== null);
  const read: typeof withBoundedReadConnection =
    canUseMutual || typing ? withBoundedReadOnlyTransaction : withBoundedReadConnection;
  reader.signal.throwIfAborted();
  return read(
    deps.pool,
    reader.deadline,
    async (client) => {
      const accounts = await readPresenceAccounts(client, reader.actor, ids);
      const self = accounts.get(viewer)!;
      const hidden = new Set(preferenceState(self).value.hiddenAccountIds);
      const visible = new Map<string, { user: PresenceUser; replying: boolean; editing: boolean; typing: boolean }>();
      const status = new Set<string>();
      const mutual = [self];
      for (const id of ids) {
        const account = accounts.get(id);
        if (!account || hidden.has(id)) continue;
        const prefs = preferenceState(account).value;
        if (prefs.invisible || prefs.hiddenAccountIds.includes(viewer)) continue;
        const name = account.displayName?.trim() || account.handle || id;
        const { replying, editing, typing } = prefs;
        visible.set(id, { user: { accountId: id, name }, replying, editing, typing });
        if (!profiles.has(id)) continue;
        if (prefs.visibility === 'everyone') status.add(id);
        if (prefs.visibility === 'mutual' && canUseMutual) mutual.push(account);
      }
      if (mutual.length > 1) {
        const targets = await presenceFollowTargets(client, mutual);
        const owner = targets.get(viewer);
        if (owner) {
          for (const target of targets.values()) {
            if (target.id !== viewer && (await mutualFollowAudience(client, owner, target))) status.add(target.id);
          }
        }
      }
      const members =
        typing && conversation && (await readExplicitExposureGrant(client, MESSAGING_GATE, viewer))
          ? await activeTypingRoster(client, viewer, conversation.conversationId, conversation.membershipId)
          : null;
      const tenures = new Map<string, string>();
      for (const { accountId, membershipId } of members ?? []) {
        if (
          visible.get(accountId)?.typing &&
          sampled.includes(accountId) &&
          (await readExplicitExposureGrant(client, MESSAGING_GATE, accountId))
        )
          tenures.set(accountId, membershipId);
      }
      return { visible, status, members, tenures };
    },
    { signal: reader.signal },
  );
}

async function composing(
  thread: Thread,
  accountId: string,
  scope: Extract<Scope, { kind: 'thread.replying' | 'post.editing' }>,
) {
  if (!thread) return false;
  return concealed(() =>
    scope.kind === 'post.editing'
      ? thread.canCompose(accountId, true, scope.postId)
      : thread.canCompose(accountId, false, scope.parentId),
  );
}

export function createPresenceAuthority(deps: ContentReadDependencies): PresenceAuthority {
  async function access(reader: PresenceReader, scopes: readonly Scope[], publishing: boolean) {
    requireReader(reader);
    const thread = await threadFor(deps, reader, scopes, !publishing);
    const { status, members } = await audience(deps, reader, scopes, publishing);
    const result: (TopicAccess | null)[] = [];
    for (const scope of scopes) {
      reader.signal.throwIfAborted();
      switch (scope.kind) {
        case 'online':
          result.push({});
          break;
        case 'account':
          result.push(status.has(scope.accountId) ? {} : null);
          break;
        case 'realm.active':
          result.push((await readRealmIdentity(deps, reader.actor, scope.realmId, reader)) ? {} : null);
          break;
        case 'conversation.typing':
          result.push(members ? (publishing ? {} : { members }) : null);
          break;
        case 'thread.viewing':
          result.push(
            thread
              ? {
                  ...(thread.realmId ? { realmId: thread.realmId } : {}),
                  ...(thread.latestPostAt ? { latestPostAt: thread.latestPostAt } : {}),
                  ...(thread.latestPostId === undefined ? {} : { latestPostId: thread.latestPostId }),
                }
              : null,
          );
          break;
        case 'thread.replying':
        case 'post.editing': {
          const target = scope.kind === 'post.editing' ? scope.postId : scope.parentId;
          const readable = thread && (!target || thread.readable(target));
          result.push(
            readable && (!publishing || (await composing(thread, reader.actor.accountId, scope))) ? {} : null,
          );
          break;
        }
      }
    }
    return result;
  }

  async function disclose(reader: PresenceReader, sets: readonly CandidateSet[]) {
    requireReader(reader);
    const topics = sets.map((set) => set.topic);
    const sampled = sets.flatMap((set) => set.accountIds);
    if (sampled.length > 64) throw new ProblemError('invalid_request');
    const thread = await threadFor(deps, reader, topics, false);
    // Content standing can take several independent reads. Observe privacy
    // last so an intervening mute or invisible switch takes effect here.
    const eligible: string[][] = [];
    for (const { topic, accountIds } of sets) {
      const ids: string[] = [];
      for (const id of new Set(accountIds)) {
        reader.signal.throwIfAborted();
        if (id === reader.actor.accountId || routeOf(id) === null) continue;
        if (
          (topic.kind === 'post.editing' || topic.kind === 'thread.replying') &&
          !(await composing(thread, id, topic))
        )
          continue;
        ids.push(id);
      }
      eligible.push(ids);
    }
    const { visible, status, tenures } = await audience(deps, reader, topics, false, eligible.flat());
    return sets.map(({ topic, members }, index) => {
      const users: PresenceUser[] = [];
      for (const id of eligible[index]!) {
        const candidate = visible.get(id);
        if (!candidate) continue;
        switch (topic.kind) {
          case 'account':
            if (id === topic.accountId && status.has(id)) users.push(candidate.user);
            break;
          case 'conversation.typing':
            if (members?.some((m) => m.accountId === id && m.membershipId === tenures.get(id)))
              users.push(candidate.user);
            break;
          case 'post.editing':
          case 'thread.replying':
            if (topic.kind === 'post.editing' ? candidate.editing : candidate.replying) users.push(candidate.user);
            break;
        }
      }
      return users;
    });
  }

  return {
    ...presencePreferences(deps.pool),
    publish: (reader, scopes) => access(reader, scopes, true),
    read: (reader, topics) => access(reader, topics, false),
    disclose,
  };
}

/** Bind the two accepted tenures and both privacy revisions. Hiding and then showing
 * presence again cannot reactivate an earlier invitation. */
export async function playPair(
  deps: ContentReadDependencies,
  reader: PresenceReader,
  input: { conversationId: string; membershipId: string },
) {
  requireReader(reader);
  if (!(await admitted(deps, reader, MESSAGING_GATE, 'account:update'))) throw new ProblemError('forbidden');
  const canUseMutual = await admitted(deps, reader, 'personal_library', 'follow:list');
  return withBoundedReadOnlyTransaction(
    deps.pool,
    reader.deadline,
    async (client) => {
      const viewer = reader.actor.accountId;
      const detail = await new MessagingStore(client, viewer).detail(input.conversationId).catch((error: unknown) => {
        if (error instanceof MessagingError) throw new ProblemError('forbidden');
        throw error;
      });
      const peer = detail.peerAccountId;
      if (
        !peer ||
        detail.kind !== 'direct' ||
        detail.state !== 'open' ||
        detail.membershipId !== input.membershipId ||
        detail.members.length !== 2 ||
        detail.members.some((member) => member.membership !== 'active') ||
        !(await readExplicitExposureGrant(client, MESSAGING_GATE, viewer)) ||
        !(await readExplicitExposureGrant(client, MESSAGING_GATE, peer))
      )
        throw new ProblemError('forbidden');
      const accounts = await readPresenceAccounts(client, reader.actor, [peer]);
      const a = accounts.get(viewer);
      const b = accounts.get(peer);
      if (!a || !b) throw new ProblemError('forbidden');
      const left = preferenceState(a),
        right = preferenceState(b);
      if (
        left.value.invisible ||
        right.value.invisible ||
        left.value.visibility === 'nobody' ||
        right.value.visibility === 'nobody' ||
        left.value.hiddenAccountIds.includes(peer) ||
        right.value.hiddenAccountIds.includes(viewer)
      )
        throw new ProblemError('forbidden');
      if (left.value.visibility === 'mutual' || right.value.visibility === 'mutual') {
        if (!canUseMutual) throw new ProblemError('forbidden');
        const targets = await presenceFollowTargets(client, [a, b]);
        const owner = targets.get(viewer),
          other = targets.get(peer);
        if (!owner || !other || !(await mutualFollowAudience(client, owner, other)))
          throw new ProblemError('forbidden');
      }
      const fence = detail.members
        .map(({ accountId, membershipId }) =>
          [accountId, membershipId, accountId === viewer ? left.version : right.version].join(':'),
        )
        .sort()
        .join('/');
      return { viewer, fence };
    },
    { signal: reader.signal },
  );
}

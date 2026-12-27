import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { realmGovernanceAuthorization } from '../community/realm-governance.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor, Resource } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import { accessCommandAuthorization } from './access-port.ts';
import {
  READ_CLASSIFICATIONS_ACTION,
  classificationGate,
  classificationRealm,
  prepareClassificationRead,
  prepareClassificationRealm,
  requireOpenDiscussionDirectory,
  type ClassificationDependencies,
} from './classification-evidence.ts';
import ceiling from './discussion-link-ceiling.sql';
import create from './discussion-link-create.sql';
import lock from './discussion-link-lock.sql';
import page from './discussion-link-page.sql';
import pair from './discussion-link-pair.sql';
import remove from './discussion-link-remove.sql';
import { LINK_WINDOW, type LinkInput, type LinkPage, type LinkQuery } from './discussion-link-schemas.ts';
import type { ReadContext, RequestContext } from './model.ts';
import policy from './read-publication-policy.sql';
import { ContentNotFoundError, prepareDiscussionHeads, snapshot } from './reads.ts';

async function board(client: AccessClient, realm: Resource) {
  const row = await nativeSourceQuery(client, policy, {
    route: realm.route,
    realm_id: realm.id,
    purpose: 'discussion',
  });
  if (!row?.board_id) throw new ContentNotFoundError();
  return row.board_id;
}

export async function readDiscussionLinks(
  deps: ClassificationDependencies,
  realmId: string,
  threadId: string,
  context: ReadContext,
  query: LinkQuery,
  audience: 'public' | 'private',
): Promise<LinkPage> {
  const { actor, deadline } = context;
  const directory = audience === 'public';
  const gate = () =>
    directory
      ? requireOpenDiscussionDirectory(deps, deadline)
      : classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
  await gate();
  const realm = classificationRealm(realmId);
  if (routeOf(threadId) === null) throw new ContentNotFoundError();
  const { openingRevisionId } = query;
  const binding = {
    route: directory ? 'realm.public_discussion_links' : 'realm.discussion_links',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: { realmId, threadId, openingRevisionId },
  };
  const now = new Date(deps.cursorNow());
  let after = '00000000-0000-0000-0000-000000000000';
  let epoch: number | undefined;
  let through: string | undefined;
  if (query.cursor) {
    const position = await decodeListCursor(deps.tokens, binding, query.cursor, now);
    if (
      !position.ok ||
      position.after.length !== 2 ||
      typeof position.after[0] !== 'string' ||
      routeOf(position.after[0]) === null ||
      typeof position.after[1] !== 'string' ||
      routeOf(position.after[1]) === null ||
      position.after[0] >= position.after[1]
    )
      throw new ProblemError('invalid_cursor');
    after = position.after[0];
    epoch = position.epoch;
    through = position.after[1];
  }
  const verify = directory
    ? await prepareClassificationRead(deps, realm, context, 'public')
    : await prepareClassificationRealm(deps, realm, context);
  const disclose = await prepareDiscussionHeads(deps, context, realmId);
  const { anchor, value } = await snapshot(deps, realmId, context, async (client) => {
    const authority = await verify(client);
    const boardId = await board(client, realm);
    const key = { route: realm.route, realm_id: realmId, thread_id: threadId };
    const end = through ?? (await nativeSourceQuery(client, ceiling, key))?.other_id ?? after;
    const rows = await nativeSourceQuery(client, page, {
      ...key,
      first: !query.cursor,
      after_id: after,
      through_id: end,
      size: LINK_WINDOW + 1,
    });
    const window = rows.slice(0, LINK_WINDOW).map(({ link_id, other_id, duplicate, outgoing }) => {
      if (!link_id || !other_id || duplicate == null || outgoing == null)
        throw new ProblemError('dependency_unavailable');
      return { link_id, other_id, duplicate, outgoing };
    });
    const heads = await disclose(client, boardId, [threadId, ...window.map((row) => row.other_id)]);
    if (heads.get(threadId)?.openingRevisionId !== openingRevisionId) throw new ContentNotFoundError();
    const links: LinkPage['links'] = [];
    for (const row of window) {
      const head = heads.get(row.other_id);
      if (head)
        links.push({
          ...head,
          linkId: row.link_id,
          relation: !row.duplicate ? 'related' : row.outgoing ? 'duplicateOf' : 'duplicate',
        });
    }
    return {
      links,
      end,
      canManage: !directory && 'canManage' in authority && authority.canManage === true,
      // The canonical row is always first. At a full window the last raw key is always an ordinary neighbor.
      next: rows.length > LINK_WINDOW ? window[LINK_WINDOW - 1]!.other_id : null,
    };
  });
  if (epoch !== undefined && anchor.epoch !== epoch) throw new ProblemError('invalid_cursor');
  const nextCursor = value.next
    ? await encodeListCursor(deps.tokens, binding, { epoch: anchor.epoch, after: [value.next, value.end] }, now)
    : null;
  await gate();
  return { realmId, threadId, openingRevisionId, canManage: value.canManage, links: value.links, nextCursor };
}

export async function setDiscussionLink(
  deps: ClassificationDependencies,
  actor: Actor,
  realmId: string,
  threadId: string,
  input: LinkInput,
  context: RequestContext,
) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const { targetId, openingRevisionId, targetOpeningRevisionId, relation, removeLinkId } = input;
  if (threadId === targetId) throw new ProblemError('invalid_request');
  if (routeOf(threadId) === null || routeOf(targetId) === null) throw new ContentNotFoundError();
  const realm = classificationRealm(realmId);
  const { deadline } = context;
  const authority = realmGovernanceAuthorization(
    await accessCommandAuthorization(
      deps.access,
      actor,
      'realm:manage',
      realm,
      { pool: deps.pool, deadline },
      () => new GrantDeniedError(),
    ),
    realm,
  );
  const prepare = async (attempt: CommandAttempt) => {
    await classificationGate(deps, actor, deadline, 'realm:manage');
    const proof = await authority.prepare!(attempt);
    const verify = await prepareClassificationRealm(deps, realm, { actor, deadline }, attempt);
    const disclose = await prepareDiscussionHeads(deps, { actor, deadline }, realmId, attempt);
    return { proof, verify, disclose };
  };
  const authorization: CommandAuthorization = {
    ...authority,
    prepare,
    async authorize(tx, attempt, evidence) {
      const { proof, verify, disclose } = evidence as Awaited<ReturnType<typeof prepare>>;
      const mode = await authority.authorize(tx, attempt, proof);
      if (!(await verify(tx)).canManage) throw new GrantDeniedError();
      const heads = await disclose(tx, await board(tx, realm), [threadId, targetId]);
      const source = heads.get(threadId);
      const target = heads.get(targetId);
      if (!source || !target) throw new ContentNotFoundError();
      if (source.openingRevisionId !== openingRevisionId || target.openingRevisionId !== targetOpeningRevisionId)
        throw new ProblemError('conflict');
      return mode;
    },
  };
  const principal = principalCommandIdentity(actor);
  const kind = 'content.discussion.link';
  const digest = createHash('sha256')
    .update(canonicalize([principal, kind, realmId, threadId, input])!)
    .digest();
  return runCommand<{ linked: boolean }>(
    deps.pool,
    {
      ...principal,
      partition: partitionOf(realm.route),
      deadline,
      clock: deps.clock,
      authorization,
      receipt: { kind, key: context.idempotencyKey, digest },
    },
    async (tx) => {
      const home = { route: realm.route, realm_id: realmId };
      const lower = threadId < targetId ? threadId : targetId;
      const upper = threadId < targetId ? targetId : threadId;
      const source = relation === 'related' ? lower : relation === 'duplicateOf' ? threadId : targetId;
      const target = source === threadId ? targetId : threadId;
      const duplicate = relation !== 'related';
      const current = await nativeSourceQuery(tx, pair, { ...home, lower_id: lower, upper_id: upper });
      if (current && (current.source_id !== source || current.duplicate !== duplicate))
        throw new ProblemError('conflict');
      if (removeLinkId && current?.link_id !== removeLinkId) throw new ProblemError('conflict');
      if (!removeLinkId && current) return noEffect({ linked: true });
      // A purge must never finish before an already admitted insert arrives.
      // Both Posts were disclosed on this snapshot. An intervening update
      // causes a serialization retry, which repeats that disclosure.
      if (!removeLinkId) {
        const openings = await nativeSourceQuery(tx, lock, {
          lower_route: routeOf(lower)!,
          lower_id: lower,
          upper_route: routeOf(upper)!,
          upper_id: upper,
        });
        if (openings.length !== 2) throw new ContentNotFoundError();
      }
      const linkId = removeLinkId ?? newId(realm.route);
      const key = { ...home, source_id: source, target_id: target, link_id: linkId };
      const result = removeLinkId
        ? await tx.query(remove.sql, nativeQueryValues(remove, key))
        : await tx.query(create.sql, nativeQueryValues(create, { ...key, duplicate }));
      if (result.rowCount !== 1) throw new ProblemError('conflict');
      const linked = !removeLinkId;
      return {
        value: { linked },
        events: [
          {
            type: 'com.rezics.content.discussion.link.changed.v1',
            subject: realmId,
            data: { realmId, actorId: actor.accountId, sourceId: source, targetId: target, duplicate, linkId, linked },
          },
        ],
      };
    },
  );
}

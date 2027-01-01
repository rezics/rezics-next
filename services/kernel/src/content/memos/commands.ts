import { registerTrash, consumeTrash } from '../../command/trash.ts';
import { documentChecklist } from '@rezics/document';
import { createHmac } from 'node:crypto';
import {
  authoritativeTimeValue,
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import type { Actor } from '../../request/access.ts';
import { newId, partitionOf, routeOf } from '../../route/route.ts';
import { lockKnowledgeRevisionAccounts, resourceAuthorization } from '../access-port.ts';
import { RevisionPreconditionError } from '../commands.ts';
import { DocumentTooLargeError, validateContentBody } from '../document.ts';
import { declarePersonalHistory } from '../knowledge-personal-history.ts';
import { currentPersonalAccount, personalOwner } from '../knowledge-personal.ts';
import {
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
} from '../knowledge-model.ts';
import { prepareMemoLinks, MEMO_EXCERPT_LIMIT, MEMO_SUBJECT_LIMIT } from './authority.ts';
import {
  foldMemoText,
  memoInstant,
  memoTagKey,
  memoTags,
  MEMO_TEXT_BYTES,
  type MemoOrganization,
} from './organization.ts';
import addRelation from './add-relation.sql';
import removeRelation from './remove-relation.sql';
import addTags from './add-tags.sql';
import removeTags from './remove-tags.sql';
import { memoRevision } from './store.ts';
import advance from './advance.sql';
import append from './append.sql';
import create from './create.sql';
import lock from './lock.sql';

type Link = { add: string } | { remove: number };
type Relation = { add: string; expectedTargetVersionId: string } | { remove: string };
type Existing = { memoId: string; expectedVersionId: string };
type Change =
  | (MemoOrganization & { kind: 'create'; body: unknown; originalCapturedAt?: string })
  | (Existing & MemoOrganization & { kind: 'revise'; body?: unknown; link?: Link; relation?: Relation })
  | (Existing & { kind: 'trash' | 'restore' });
type Receipt = { memoId: string; revisionId: string; versionId: string };
type Locked = {
  memo_id: string;
  version_id: string;
  head_revision_id: string;
  deleted_at: Date | null;
  pinned: boolean;
  tags: string[];
};

function memoBody(input: unknown) {
  const { snapshot, canonicalBytes, sha256, searchText } = validateContentBody(input);
  const text = searchText.trim();
  if (snapshot.profile !== 'text' || !text || text.includes('\0')) throw new KnowledgeInvalidInputError();
  // Cap the UTF-16 prefix before counting code points. Never cut a surrogate pair.
  const excerpt = Array.from(text.slice(0, MEMO_EXCERPT_LIMIT * 2))
    .slice(0, MEMO_EXCERPT_LIMIT)
    .join('');
  const folded = foldMemoText(text);
  if (Buffer.byteLength(folded) > MEMO_TEXT_BYTES) throw new DocumentTooLargeError();
  return {
    folded,
    checklist: documentChecklist(snapshot.doc),
    revision: { body: Buffer.from(canonicalBytes), digest: Buffer.from(sha256, 'hex'), excerpt },
  };
}

async function nextRevision(
  tx: CommandTransaction,
  route: number,
  owner: string,
  memo: string,
  body: ReturnType<typeof memoBody>['revision'] | undefined,
  link: Link | undefined,
  disclose: Awaited<ReturnType<typeof prepareMemoLinks>> | undefined,
) {
  const previous = await memoRevision(tx, route, owner, memo);
  if (!previous) throw new KnowledgeNotFoundError();
  const subjects = [...previous.subject_ids];
  if (link && 'add' in link) {
    if (!disclose || (await disclose(tx))[0]?.original !== link.add) throw new KnowledgeNotFoundError();
    if (subjects.length >= MEMO_SUBJECT_LIMIT || subjects.includes(link.add)) throw new KnowledgeInvalidInputError();
    subjects.push(link.add);
  } else if (link) {
    if (!Number.isInteger(link.remove) || link.remove < 0 || link.remove >= subjects.length)
      throw new KnowledgeInvalidInputError();
    subjects.splice(link.remove, 1);
  }
  return {
    ...(body ?? { body: previous.canonical_bytes, digest: previous.body_sha256, excerpt: previous.excerpt }),
    subjects,
  };
}

export async function changeMemo(
  deps: KnowledgeDependencies,
  actor: Actor,
  owner: string,
  input: Change,
  context: KnowledgeCommandContext,
  receiptOnly = false,
) {
  const viewer = personalOwner(actor, owner);
  const { route } = viewer;
  const change = structuredClone(input);
  const memo = change.kind === 'create' ? newId(route) : change.memoId;
  if (routeOf(memo) !== route) throw new KnowledgeNotFoundError();
  const link = change.kind === 'revise' ? change.link : undefined;
  const relation = change.kind === 'revise' ? change.relation : undefined;
  const target = relation && 'add' in relation ? relation.add : undefined;
  if (change.kind === 'revise' && relation) {
    if (
      link ||
      change.body !== undefined ||
      change.tags !== undefined ||
      change.pinned !== undefined ||
      target === memo
    )
      throw new KnowledgeInvalidInputError();
    if (routeOf('add' in relation ? relation.add : relation.remove) !== route) throw new KnowledgeNotFoundError();
  }
  const body =
    change.kind === 'create' || (change.kind === 'revise' && change.body !== undefined)
      ? memoBody(change.body)
      : undefined;
  const organization = change.kind === 'create' || change.kind === 'revise' ? change : undefined;
  const original =
    change.kind === 'create' && change.originalCapturedAt !== undefined ? memoInstant(change.originalCapturedAt) : null;
  const newTags = organization?.tags === undefined ? undefined : memoTags(organization.tags);
  if (change.kind === 'revise' && !body && !link && !relation && newTags === undefined && change.pinned === undefined)
    throw new KnowledgeInvalidInputError();

  const { deadline, idempotencyKey } = context;
  const partition = partitionOf(route);
  const kind = `content.knowledge.memo.${change.kind}` as const;
  const base = resourceAuthorization({
    access: deps.access,
    actor: viewer.actor,
    action: 'account:update',
    anchor: { resource: { id: owner, route }, validate: (client) => currentPersonalAccount(client, viewer) },
    context: { pool: deps.pool, deadline, partition },
  });
  let locked: Locked | undefined;
  let destination: Locked | undefined;
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      if (
        (await lockKnowledgeRevisionAccounts(tx, owner, owner, route)) !== 'active' ||
        !(await currentPersonalAccount(tx, viewer))
      )
        throw new KnowledgeNotFoundError();
      const mode = await base.authorize(tx, attempt, evidence);
      if (change.kind !== 'create') {
        const { rows } = await tx.query<Locked>(
          lock.sql,
          nativeQueryValues(lock, {
            route,
            owner,
            ids: target ? [memo, target] : [memo],
            at: authoritativeTimeValue(attempt.time),
          }),
        );
        locked = rows.find((row) => row.memo_id === memo);
        destination = rows.find((row) => row.memo_id === target);
        if (!locked) throw new KnowledgeNotFoundError();
      }
      return mode;
    },
  };
  const options = {
    ...principalCommandIdentity(viewer.actor),
    partition,
    deadline,
    authorization,
    receipt: {
      kind,
      key: idempotencyKey,
      digest: createHmac('sha256', deps.routeKey)
        .update('rezics.content.knowledge.memo.receipt.v1\0')
        .update(requestDigest(kind, viewer.actor, { owner, change }))
        .digest(),
    },
  };
  // Checking an interrupted import must never create a memo after the local source changed.
  if (receiptOnly) {
    if (change.kind !== 'create') throw new KnowledgeInvalidInputError();
    const replay = await preflightCommandReceipt<Receipt>(deps.pool, options);
    if (!replay) throw new KnowledgeNotFoundError();
    return replay;
  }
  let disclose: Awaited<ReturnType<typeof prepareMemoLinks>> | undefined;
  if (link && 'add' in link) {
    // A previously accepted link may since have disappeared. Its receipt carries no Subject or body.
    const replay = await preflightCommandReceipt<Receipt>(deps.pool, options);
    if (replay) return replay;
    options.authorization = {
      ...authorization,
      async prepare(attempt) {
        const proof = await base.prepare!(attempt);
        disclose = await prepareMemoLinks(deps, viewer.actor, [link.add], deadline);
        return proof;
      },
    };
  }
  return runCommand<Receipt>(deps.pool, options, async (tx, { time }) => {
    const at = authoritativeTimeValue(time);
    const version = newId(route);
    if (change.kind !== 'create') {
      if (!locked || locked.version_id !== change.expectedVersionId) throw new RevisionPreconditionError();
      if ((locked.deleted_at !== null) !== (change.kind === 'restore')) throw new KnowledgeNotFoundError();
    }
    // Check the chosen destination only for a fresh command. Replay may follow trash or a later edit.
    if (relation && 'add' in relation) {
      if (!destination || destination.deleted_at !== null) throw new KnowledgeNotFoundError();
      if (destination.version_id !== relation.expectedTargetVersionId) throw new RevisionPreconditionError();
    }
    const updated =
      change.kind === 'create'
        ? { ...body!.revision, subjects: [] }
        : change.kind === 'revise' && (body || link)
          ? await nextRevision(tx, route, owner, memo, body?.revision, link, disclose)
          : null;
    const revision = updated ? newId(route) : locked!.head_revision_id;
    const pinned = organization?.pinned ?? locked?.pinned ?? false;
    const tags = newTags ?? locked?.tags ?? [];
    await declarePersonalHistory(tx, kind, owner, route);
    if (change.kind === 'create') {
      // Compare the reviewed instant to this command's database time only after receipt replay.
      const inserted = await tx.query(
        create.sql,
        nativeQueryValues(create, {
          route,
          memo,
          owner,
          version,
          revision,
          at,
          original,
          pinned,
          tags,
          folded: body!.folded,
          task_total: body!.checklist.total,
          task_open: body!.checklist.open,
        }),
      );
      if (inserted.rowCount !== 1) throw new KnowledgeInvalidInputError();
    } else {
      const moved = await tx.query(
        advance.sql,
        nativeQueryValues(advance, {
          route,
          memo,
          version,
          revision,
          pinned,
          tags,
          folded: body?.folded ?? null,
          task_total: body?.checklist.total ?? null,
          task_open: body?.checklist.open ?? null,
          expected: change.expectedVersionId,
          deleted: change.kind === 'trash' ? at : null,
        }),
      );
      if (moved.rowCount !== 1) throw new RevisionPreconditionError();
      const item = { route, ownerId: owner, kind: 'knowledge_memo', id: memo };
      if (change.kind === 'trash') await registerTrash(tx, { ...item, deletedAt: at, deletionId: version });
      if (change.kind === 'restore' && !(await consumeTrash(tx, { ...item, deletionId: change.expectedVersionId })))
        throw new KnowledgeNotFoundError();
    }
    if (relation) {
      const source = { route, owner, source: memo };
      if ('add' in relation) {
        const added = await tx.query(
          addRelation.sql,
          nativeQueryValues(addRelation, { ...source, relation: newId(route), target: relation.add, at }),
        );
        if (added.rowCount !== 1) throw new KnowledgeInvalidInputError();
      } else {
        const removed = await tx.query(
          removeRelation.sql,
          nativeQueryValues(removeRelation, { ...source, relation: relation.remove }),
        );
        if (removed.rowCount !== 1) throw new KnowledgeNotFoundError();
      }
    }
    // Active membership is replaced under the same head lock. A restore uses the retained display labels.
    if (locked?.tags.length && (newTags !== undefined || change.kind === 'trash')) {
      await tx.query(removeTags.sql, nativeQueryValues(removeTags, { route, memo }));
    }
    if (tags.length && (newTags !== undefined || change.kind === 'restore')) {
      const keys = tags.map(memoTagKey);
      const added = await tx.query(addTags.sql, nativeQueryValues(addTags, { route, memo, keys }));
      if (added.rowCount !== keys.length) throw new Error('Incomplete private memo tag membership');
    }
    if (updated) await tx.query(append.sql, nativeQueryValues(append, { route, memo, revision, at, ...updated }));
    return {
      value: { memoId: memo, revisionId: revision, versionId: version },
      events: [{ type: 'com.rezics.content.knowledge.memo.changed.v1', subject: memo, data: {} }],
    };
  });
}

import canonicalize from 'canonicalize';
import { GrantDeniedError, PlatformClosedError } from '../access/contract/index.ts';
import { consumeTrash, registerTrash, type TrashAdapter } from '../command/trash.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ContentNotFoundError } from './command-errors.ts';
import { ContentNotFoundError as ReadNotFoundError } from './read-errors.ts';
import { Value } from 'typebox/value';
import {
  authoritativeTimeValue,
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import {
  classificationGate,
  classificationPolicy,
  classificationRealm,
  prepareClassificationRealm,
  prepareClassificationTargets,
  READ_CLASSIFICATIONS_ACTION,
  type ClassificationDependencies,
} from './classification-evidence.ts';
import { openingTerm, selection } from './classification-reader.ts';
import { DISCUSSION_VIEW_LIMIT, discussionViewSchemas, type DiscussionViewChange } from './discussion-view-schemas.ts';
import { enrollmentKeys, selectionSubjects, viewSignals } from './discussion-view-selection.ts';
import { storedSelection, storedViews } from './discussion-view-store.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { RequestContext } from './model.ts';
import { snapshot } from './reads.ts';
import {
  declareWatchHistory,
  requireWatchOwner,
  watchAuthorization,
  watchOwner,
  watchReceipt,
  type WatchDependencies,
} from './watch-authority.ts';
import { requireCurrentWatchSession } from './watch-management.ts';
import save from './discussion-view-save.sql';
import clear from './discussion-view-clear.sql';
import enroll from './discussion-view-enroll.sql';
import remove from './discussion-view-remove.sql';
import retained from './discussion-view-retained.sql';
import restore from './discussion-view-restore.sql';

const kind = 'content.discussion_view.change';

function invalid(): never {
  throw new ProblemError('invalid_request');
}

function conflict(): never {
  throw new ProblemError('conflict');
}

export async function listDiscussionViews(deps: WatchDependencies, actor: Actor, accountId: string, deadline: number) {
  const owner = await requireWatchOwner(deps, actor, deadline, accountId);
  const page = await snapshot(deps, owner.id, { deadline }, (client) => storedViews(client, owner));
  await requireWatchOwner(deps, actor, deadline, accountId);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  return { anchor: page.anchor, value: { views: page.value.map(({ boardId, ...view }) => view) } };
}

type RestoreView = { action: 'restore'; viewId: string; deletionId: string };

async function savedTarget(
  deps: ClassificationDependencies,
  owner: ReturnType<typeof watchOwner>,
  viewId: string,
  restoring: boolean,
  deadline: number,
) {
  await requireWatchOwner(deps, owner.actor, deadline, owner.id);
  const { value } = await snapshot(deps, owner.id, { deadline }, async (client) => {
    if (!restoring) return (await storedViews(client, owner)).find((view) => view.viewId === viewId);
    const row = await retained.run(client, { route: owner.route, owner: owner.id, view_id: viewId });
    if (!row) return null;
    return {
      realmId: row.realm_id,
      boardId: row.board_id,
      selection: storedSelection(row.selection),
      revision: row.revision,
    };
  });
  return value;
}

/** Saving, restoring and starting alerts need current directory admission.
 * An owner who loses access can still stop alerts or remove a saved view. */
async function targetOf(
  deps: ClassificationDependencies,
  owner: ReturnType<typeof watchOwner>,
  change: DiscussionViewChange | RestoreView,
  deadline: number,
) {
  if (change.action !== 'subscribe' && change.action !== 'save' && change.action !== 'restore') return null;
  const { actor } = owner;
  await classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
  const saved =
    change.action === 'save'
      ? null
      : await savedTarget(deps, owner, change.viewId, change.action === 'restore', deadline);
  const request = change.action === 'save' ? change : saved;
  if (!request) throw new ProblemError('not_found');
  const { realmId, selection: query } = request;
  const realm = classificationRealm(realmId);
  const check = await prepareClassificationRealm(deps, realm, { actor, deadline });
  const { value: policy } = await snapshot(deps, realmId, { deadline }, async (client) => {
    await check(client);
    return classificationPolicy(client, realm);
  });
  if (change.action === 'save' && policy.revision !== change.policyRevision) conflict();
  if (saved && saved.boardId !== policy.boardId) conflict();
  // Resolve only referenced paths. An unavailable unrelated option cannot prevent saving.
  const ids = selectionSubjects(policy.fields, query);
  if (ids.some((id) => routeOf(id) === null)) invalid();
  openingTerm(query.query);
  if (query.query && query.query !== query.query.trim().replace(/\s+/gu, ' ')) invalid();
  selection(policy.fields, query, new Set(ids), false);
  // A view is valid even on an empty Board. Check the same place policy without traversing its results.
  const signals = viewSignals(policy.fields, query, policy.answerMode);
  if (!signals.length) invalid();
  return { realm, policy, ids, signals, observedRevision: saved?.revision };
}

export async function changeDiscussionView(
  deps: ClassificationDependencies,
  actor: Actor,
  accountId: string,
  input: DiscussionViewChange,
  context: RequestContext,
) {
  const owner = watchOwner(actor, accountId);
  const change = structuredClone(input);
  if (!Value.Check(discussionViewSchemas().DiscussionViewChangeSchema, change)) invalid();
  if (change.viewId && routeOf(change.viewId) !== owner.route) throw new ProblemError('not_found');
  if (change.action === 'save') {
    const { name, expectedRevision, viewId } = change;
    const creating = expectedRevision === 0;
    if (
      creating === !!viewId ||
      name !== name.trim() ||
      !name.isWellFormed() ||
      name.normalize('NFC') !== name ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)
    )
      invalid();
  }
  return applyViewChange(deps, owner, change, context);
}

async function applyViewChange(
  deps: ClassificationDependencies,
  owner: ReturnType<typeof watchOwner>,
  change: DiscussionViewChange | RestoreView,
  context: Pick<RequestContext, 'deadline' | 'idempotencyKey'>,
) {
  const { deadline } = context;
  const { actor } = owner;
  const base = watchAuthorization(deps, actor, deadline);
  const target = await targetOf(deps, owner, change, deadline);
  const prepare = async (attempt: CommandAttempt) => {
    const proof = await base.prepare!(attempt);
    if (!target) return { proof };
    await classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
    const read = await prepareClassificationRealm(deps, target.realm, { actor, deadline }, attempt);
    const subjects = await prepareClassificationTargets(deps, actor, target.ids, deadline, attempt);
    return { proof, read, subjects };
  };
  const authorization: CommandAuthorization = {
    ...base,
    prepare,
    async authorize(tx, attempt, evidence) {
      const { proof, read, subjects } = evidence as Awaited<ReturnType<typeof prepare>>;
      const mode = await base.authorize(tx, attempt, proof);
      if (target) {
        const home = await partitionReadClient(tx, partitionOf(target.realm.route));
        await read!(home);
        const current = await classificationPolicy(home, target.realm);
        if (
          current.boardId !== target.policy.boardId ||
          current.revision !== target.policy.revision ||
          current.answerRevision !== target.policy.answerRevision
        )
          conflict();
        await subjects!(tx);
      }
      return mode;
    },
  };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(owner.route),
      deadline,
      clock: deps.clock,
      authorization,
      receipt: watchReceipt(actor, kind, context.idempotencyKey, canonicalize(change)),
    },
    async (tx, command) => {
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      if (change.action === 'restore') {
        const expected = target?.observedRevision;
        if (!expected) throw new ProblemError('not_found');
        const { viewId, deletionId } = change;
        const input = { route: owner.route, owner: owner.id, view_id: viewId, expected };
        await declareWatchHistory(tx, kind, owner, true);
        if (!(await tx.query(restore.sql, nativeQueryValues(restore, input))).rowCount) conflict();
        if (
          !(await consumeTrash(tx, {
            route: owner.route,
            ownerId: owner.id,
            kind: 'discussion_view',
            id: viewId,
            deletionId,
          }))
        )
          throw new ProblemError('not_found');
        return {
          value: { viewId, revision: expected + 1 },
          events: [{ type: 'com.rezics.content.discussion-view.changed.v1', subject: owner.id, data: {} }],
        };
      }
      const rows = await storedViews(tx, owner);
      const previous = rows.find((row) => row.viewId === change.viewId);
      if (change.viewId && !previous) throw new ProblemError('not_found');
      if ((previous?.revision ?? 0) !== change.expectedRevision) conflict();
      const viewId = change.viewId ?? newId(owner.route);
      const key = { route: owner.route, owner: owner.id, view_id: viewId, expected: change.expectedRevision };
      if (
        change.action === 'save' &&
        ((previous && previous.realmId !== change.realmId) ||
          (!previous && rows.length >= DISCUSSION_VIEW_LIMIT) ||
          rows.some((row) => row.viewId !== viewId && row.name === change.name))
      )
        conflict();
      const subscribing = change.action === 'subscribe';
      // A concurrent edit cannot substitute different operands between preparation and the command snapshot.
      if (subscribing && target?.observedRevision !== change.expectedRevision) conflict();
      const changed = change.action === 'save' || change.action === 'remove' || previous?.subscribed !== subscribing;
      await declareWatchHistory(tx, kind, owner, changed);
      if (!changed) return noEffect({ viewId, revision: change.expectedRevision });
      if (change.action !== 'remove' && change.expectedRevision >= 2147483647) conflict();
      if (previous?.subscribed) await clear.run(tx, key);
      if (change.action === 'save') {
        if (
          !(await save.run(tx, {
            ...key,
            name: change.name,
            realm_id: change.realmId,
            board_id: target!.policy.boardId,
            selection: jsonObjectParameter(change.selection),
          }))
        )
          conflict();
      } else if (change.action === 'remove') {
        if (!(await remove.run(tx, key))) conflict();
        await registerTrash(tx, { route: owner.route, ownerId: owner.id, kind: 'discussion_view', id: viewId });
      } else {
        if (
          !(await enroll.run(tx, {
            ...key,
            since: subscribing ? authoritativeTimeValue(command.time) : null,
            signals: subscribing ? target!.signals : [],
            anchors: subscribing ? enrollmentKeys(previous!.selection, previous!.boardId) : [],
          }))
        )
          conflict();
      }
      return {
        value: { viewId, revision: change.expectedRevision + Number(change.action !== 'remove') },
        events: [{ type: 'com.rezics.content.discussion-view.changed.v1', subject: owner.id, data: {} }],
      };
    },
  );
}

export const discussionViewTrash: TrashAdapter = {
  kinds: ['discussion_view'],
  async preview(tx, item, ctx) {
    const owner = watchOwner(ctx.actor, item.ownerId);
    if (owner.route !== item.route || routeOf(item.id) !== owner.route) return null;
    // The shared Trash read checks account:read. Preview only the owner's inputs.
    const client = await partitionReadClient(tx, partitionOf(owner.route));
    const row = await retained.run(client, { route: owner.route, owner: owner.id, view_id: item.id });
    return row ? { title: row.name, text: storedSelection(row.selection).query ?? '' } : null;
  },
  async restoreNative(item, ctx) {
    const owner = watchOwner(ctx.actor, item.ownerId);
    if (owner.route !== item.route || routeOf(item.id) !== owner.route) throw new ProblemError('not_found');
    try {
      return await applyViewChange(
        { ...ctx, cursorNow: () => ctx.clock().getTime() },
        owner,
        { action: 'restore', viewId: item.id, deletionId: item.deletionId },
        ctx,
      );
    } catch (error) {
      if (error instanceof PlatformClosedError || error instanceof GrantDeniedError)
        throw new ProblemError('forbidden');
      if (error instanceof ContentNotFoundError || error instanceof ReadNotFoundError)
        throw new ProblemError('not_found');
      if (error instanceof ProblemError && error.code === 'invalid_request') conflict();
      if ((error as { code?: string }).code === '23505') conflict();
      throw error;
    }
  },
};

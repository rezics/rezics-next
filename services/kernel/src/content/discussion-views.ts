import canonicalize from 'canonicalize';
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
import { openingTerm, readDiscussionClassifications, selection } from './classification-reader.ts';
import {
  DISCUSSION_VIEW_LIMIT,
  DiscussionViewChangeSchema,
  type DiscussionViewChange,
} from './discussion-view-schemas.ts';
import { enrollmentKeys, publicationSelection, selectionSubjects } from './discussion-view-selection.ts';
import { storedViews } from './discussion-view-store.ts';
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

/** Saving and starting alerts both need current directory admission. Stopping or deleting never needs it. */
async function targetOf(
  deps: ClassificationDependencies,
  owner: ReturnType<typeof watchOwner>,
  change: DiscussionViewChange,
  deadline: number,
) {
  if (change.action !== 'subscribe' && change.action !== 'save') return null;
  const { actor } = owner;
  await classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
  if (change.action === 'subscribe') await requireWatchOwner(deps, actor, deadline, owner.id);
  const saved =
    change.action === 'subscribe'
      ? (await snapshot(deps, owner.id, { deadline }, (client) => storedViews(client, owner))).value.find(
          (v) => v.viewId === change.viewId,
        )
      : null;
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
  // Status availability belongs to the same place policy and viewer as the actual listing.
  if (query.answerStatus || 'replyStatus' in query) {
    const page = await readDiscussionClassifications(deps, realmId, { actor, deadline }, query);
    if (page.policyRevision !== policy.revision) conflict();
  }
  const supportsAlerts = publicationSelection(policy.fields, query);
  if (saved && (!supportsAlerts || !saved.supportsAlerts)) invalid();
  return { realm, policy, ids, supportsAlerts, observedRevision: saved?.revision };
}

export async function changeDiscussionView(
  deps: ClassificationDependencies,
  actor: Actor,
  accountId: string,
  input: DiscussionViewChange,
  context: RequestContext,
) {
  const { deadline } = context;
  const owner = watchOwner(actor, accountId);
  const change = structuredClone(input);
  if (!Value.Check(DiscussionViewChangeSchema, change)) invalid();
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
        if (current.boardId !== target.policy.boardId || current.revision !== target.policy.revision) conflict();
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
      if (previous?.subscribed && change.action !== 'remove') await clear.run(tx, key);
      if (change.action === 'save') {
        if (
          !(await save.run(tx, {
            ...key,
            name: change.name,
            realm_id: change.realmId,
            board_id: target!.policy.boardId,
            selection: jsonObjectParameter(change.selection),
            supports_alerts: target!.supportsAlerts,
          }))
        )
          conflict();
      } else if (change.action === 'remove') {
        if (!(await remove.run(tx, key))) conflict();
      } else {
        if (
          !(await enroll.run(tx, {
            ...key,
            since: subscribing ? authoritativeTimeValue(command.time) : null,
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

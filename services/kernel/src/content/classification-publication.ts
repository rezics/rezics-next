import { Value } from 'typebox/value';
import {
  authoritativeTimeValue,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandTransaction,
} from '../command/command.ts';
import { readRealmIdentityAt } from '../community/realm-read.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { partitionOf } from '../route/route.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor, Resource } from '../request/access.ts';
import { ContentNotFoundError } from './command-errors.ts';
import {
  ancestors,
  checkClassificationChange,
  InitialClassification,
  selectedSubjects,
  type ClassificationSelection,
} from './discussion-classification.ts';
import {
  classificationPolicy,
  prepareClassificationRealm,
  prepareClassificationTargets,
} from './classification-evidence.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { mediaParentSnapshot } from './media-parent.ts';
import readPolicy from './read-publication-policy.sql';

/** An optional selection is written in the same command as its opening. No second filing or cleanup step. */
export async function prepareOpeningClassification(
  deps: ContentCommandDependencies,
  actor: Actor,
  realm: Resource,
  selection: ClassificationSelection,
  deadline: number,
  attempt: CommandAttempt,
) {
  if (!Value.Check(InitialClassification, selection)) throw new ProblemError('invalid_request');
  const verifyRealm = await prepareClassificationRealm(deps, realm, { actor, deadline }, attempt);
  const observed = selection.choices.length
    ? await mediaParentSnapshot(deps.pool, realm.route, deadline, (client) => classificationPolicy(client, realm))
    : undefined;
  const verifyTargets = await prepareClassificationTargets(
    deps,
    actor,
    observed?.revision === selection.policyRevision ? selectedSubjects(observed.fields, selection.choices) : [],
    deadline,
    attempt,
  );
  // Parent authorization runs on a separate connection. Recheck the public
  // Realm and every selected value inside the Thread transaction before replay.
  const verify = async (tx: CommandTransaction, boardId: string) => {
    const client = await partitionReadClient(tx, partitionOf(realm.route));
    const { canManage } = await verifyRealm(client);
    if (!observed) {
      // The revision can advance before a receipt retry. Its publication place cannot change.
      const current = await readPolicy.run(client, { route: realm.route, realm_id: realm.id, purpose: 'discussion' });
      if (current?.board_id !== boardId) throw new ContentNotFoundError();
      return true;
    }
    const current = await classificationPolicy(client, realm);
    if (current.boardId !== boardId) throw new ContentNotFoundError();
    if (
      observed.boardId !== current.boardId ||
      observed.revision !== current.revision ||
      current.revision !== selection.policyRevision
    )
      throw new ProblemError('conflict');
    await verifyTargets(client);
    checkClassificationChange(current.fields, [], selection.choices, canManage, [], true);
    return true;
  };
  // Pin the original paths using the policy already fenced by verify. No labels or Subject names.
  const lineage: Record<string, string> = {};
  for (const field of observed?.fields ?? []) {
    for (const option of field.options) {
      if (!selection.choices.includes(option.id)) continue;
      for (const item of ancestors(field, option)) lineage[item.id] = item.parentId ?? field.id;
    }
  }
  return { verify, lineage };
}

/** A new requirement cannot invalidate a receipt for an opening with no choices.
 * Check empty forms and omitted selections only on fresh publication. */
export async function requireUnclassifiedOpening(
  tx: CommandTransaction,
  realm: Resource,
  boardId: string,
  time: AuthoritativeTime,
  publicRevision?: number,
) {
  const client = await partitionReadClient(tx, partitionOf(realm.route));
  const policy = await classificationPolicy(client, realm);
  if (policy.boardId !== boardId) throw new ContentNotFoundError();
  if (publicRevision !== undefined) {
    // Explicit empty forms already proved public visibility on this snapshot.
    if (publicRevision !== policy.revision) throw new ProblemError('conflict');
  } else {
    const head = await readRealmIdentityAt(client, realm.id, authoritativeTimeValue(time));
    if (!head) throw new ContentNotFoundError();
    // Protected Realms suspend public requirements without losing their decisions.
    if (head.visibility === 'protected') return;
  }
  checkClassificationChange(policy.fields, [], [], false, [], true);
}

export function classificationEvent(
  identity: { threadId: string; itemId: string; revisionId: string },
  realmId: string,
  actorId: string,
  policyRevision: number,
  revision: number,
  before: readonly string[],
  after: readonly string[],
) {
  return {
    type: 'com.rezics.content.thread.classified.v1',
    subject: identity.threadId,
    data: {
      ...identity,
      realmId,
      actorId,
      policyRevision,
      revision,
      added: after.filter((id) => !before.includes(id)),
      removed: before.filter((id) => !after.includes(id)),
    },
  };
}

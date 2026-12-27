import { Value } from 'typebox/value';
import type { CommandAttempt } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor, Resource } from '../request/access.ts';
import {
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
  const observed = await mediaParentSnapshot(deps.pool, realm.route, deadline, (client) =>
    classificationPolicy(client, realm),
  );
  if (observed.revision !== selection.policyRevision) throw new ProblemError('conflict');
  const verifyTargets = await prepareClassificationTargets(
    deps,
    actor,
    selectedSubjects(observed.fields, selection.choices),
    deadline,
    attempt,
  );
  return async (client: AccessClient) => {
    const { canManage } = await verifyRealm(client);
    await verifyTargets(client);
    return canManage;
  };
}

export async function requireOpeningClassification(
  client: AccessClient,
  realm: Resource,
  row: { board_id: string; classification_revision: number },
  selection?: ClassificationSelection,
  check?: Awaited<ReturnType<typeof prepareOpeningClassification>>,
) {
  if (!row.classification_revision && !selection) return;
  const policy = await classificationPolicy(client, realm);
  if (policy.boardId !== row.board_id || policy.revision !== row.classification_revision)
    throw new ProblemError('conflict');
  if (selection && (!check || selection.policyRevision !== policy.revision)) throw new ProblemError('conflict');
  checkClassificationChange(policy.fields, [], selection?.choices ?? [], check ? await check(client) : false, [], true);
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

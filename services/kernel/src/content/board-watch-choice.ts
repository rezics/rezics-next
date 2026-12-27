import { PlatformClosedError } from '../access/contract/index.ts';
import type { CommandAttempt, CommandTransaction } from '../command/command.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { accountStandingCheck, classificationWatchAdmission } from './access-port.ts';
import {
  classificationGate,
  classificationLabels,
  classificationPolicy,
  classificationRealm,
  prepareClassificationRealm,
  prepareClassificationTargets,
} from './classification-evidence.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { selectedSubjects, type ClassificationField } from './discussion-classification.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';
import type { WatchChoice } from './schemas.ts';

type Target = { boardId: string; realmId: string | null; choiceId: string };
type Viewer = { actor: Actor } | { recipientId: string };

function assignmentField(fields: ClassificationField[], choiceId: string) {
  return fields.find((item) => item.source === 'assignment' && item.options.some((option) => option.id === choiceId));
}

/** Reauthorize both enrollment and replay against the selected Realm in the command snapshot. */
export async function prepareWatchChoice(
  deps: ContentCommandDependencies,
  actor: Actor,
  target: Target,
  policyRevision: number,
  deadline: number,
  attempt: CommandAttempt,
) {
  if (!target.realmId) throw new ContentNotFoundError();
  await classificationGate(deps, actor, deadline, 'realm:read');
  const realm = classificationRealm(target.realmId);
  const verifyRealm = await prepareClassificationRealm(deps, realm, { actor, deadline }, attempt);
  const { value } = await snapshot(deps, realm.id, { deadline }, (client) => classificationPolicy(client, realm));
  if (value.boardId !== target.boardId || !assignmentField(value.fields, target.choiceId))
    throw new ContentNotFoundError();
  if (value.revision !== policyRevision) throw new ProblemError('conflict');
  const verifySubjects = await prepareClassificationTargets(
    deps,
    actor,
    selectedSubjects(value.fields, [target.choiceId]),
    deadline,
    attempt,
  );
  return async (tx: CommandTransaction) => {
    const home = await partitionReadClient(tx, partitionOf(realm.route));
    await verifyRealm(home);
    const current = await classificationPolicy(home, realm);
    if (current.boardId !== target.boardId || current.revision !== policyRevision) throw new ProblemError('conflict');
    await verifySubjects(tx);
  };
}

/** Resolve a direct assignment against its live Realm policy. Workers have no bearer or client scopes. */
export async function watchChoice(
  deps: ContentCommandDependencies,
  viewer: Viewer,
  target: Target,
  deadline: number,
): Promise<{ choice: WatchChoice; revision: number } | null> {
  if (!target.realmId) return null;
  const realm = classificationRealm(target.realmId);
  const actor = 'actor' in viewer ? viewer.actor : ({ kind: 'anonymous' } as const);
  const context = { actor, deadline };
  try {
    const admitted = async () => {
      if ('actor' in viewer) {
        await classificationGate(deps, viewer.actor, deadline, 'realm:read');
        return true;
      }
      return classificationWatchAdmission(viewer.recipientId, deps.pool, deps.clock(), deadline);
    };
    if (!(await admitted())) return null;
    const observe = async () => {
      const verify = await prepareClassificationRealm(deps, realm, context);
      return snapshot(deps, realm.id, context, async (client) => {
        await verify(client);
        return classificationPolicy(client, realm);
      });
    };
    const initial = await observe();
    const { fields, boardId, revision } = initial.value;
    if (boardId !== target.boardId) return null;
    const field = assignmentField(fields, target.choiceId);
    const option = field?.options.find((value) => value.id === target.choiceId);
    if (!field || !option) return null;
    // Every Subject in the path must still qualify, even if the selected option uses a local label.
    const ids = selectedSubjects(fields, [option.id]);
    const labels = await classificationLabels(deps, context, ids);
    if (labels.eligible.size !== ids.length) return null;
    if ('recipientId' in viewer) {
      for (const id of ids) {
        const route = routeOf(id);
        if (route === null) return null;
        const resource = { id, route };
        const decisions = await accountStandingCheck(deps.access, {
          accountId: viewer.recipientId,
          action: 'subject:read',
          target: { ...resource, eligibility: subjectReadEligibility(resource) },
          context: { pool: deps.pool, deadline },
        });
        if (!decisions[id]) return null;
      }
    }
    const name = option.subjectId ? labels.subjects.find((item) => item.id === option.subjectId)?.name : option.label;
    if (!name) return null;
    await labels.verify();
    const current = await observe();
    if (
      current.anchor.epoch !== initial.anchor.epoch ||
      current.value.boardId !== boardId ||
      current.value.revision !== revision
    )
      throw new ProblemError('dependency_unavailable');
    if (!(await admitted())) return null;
    return { choice: { choiceId: option.id, name, fieldName: field.name }, revision };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof PlatformClosedError) return null;
    throw error;
  }
}

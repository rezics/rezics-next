import { PlatformClosedError } from '../access/contract/index.ts';
import type { CommandAttempt, CommandTransaction } from '../command/command.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { accountStandingCheck, classificationWatchAdmission } from './access-port.ts';
import {
  READ_CLASSIFICATIONS_ACTION,
  classificationGate,
  classificationLabels,
  classificationPolicy,
  classificationRealm,
  prepareClassificationRead,
  prepareClassificationTargets,
} from './classification-evidence.ts';
import { ContentNotFoundError as CommandNotFoundError } from './command-errors.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { ancestors, type ClassificationField } from './discussion-classification.ts';
import { ContentNotFoundError, realmReadableByAccount, snapshot } from './reads.ts';
import type { WatchScope } from './schemas.ts';

type Target = { boardId: string; realmId: string | null; choiceIds: readonly string[] };
type Viewer = { actor: Actor } | { recipientId: string };

function assignments(fields: ClassificationField[], choiceIds: readonly string[]) {
  const wanted = new Set(choiceIds);
  const options = fields.flatMap((field) =>
    field.source === 'assignment'
      ? field.options
          .filter((option) => wanted.has(option.id))
          .map((option) => ({
            field,
            option,
            path: ancestors(field, option).flatMap((ancestor) => (ancestor.subjectId ? [ancestor.subjectId] : [])),
          }))
      : [],
  );
  return { options, subjects: [...new Set(options.flatMap((item) => item.path))] };
}

export function storedWatchChoices(values: readonly (string | null)[]): string[] {
  const ids = values.filter((value): value is string => value !== null);
  if (ids.length !== values.length || ids.length > 32 || new Set(ids).size !== ids.length)
    throw new ProblemError('dependency_unavailable');
  return ids;
}

/** Reauthorize both enrollment and replay against the selected Realm in the command snapshot. */
export async function prepareWatchSelection(
  deps: ContentCommandDependencies,
  actor: Actor,
  target: Target,
  policyRevision: number,
  deadline: number,
  attempt: CommandAttempt,
) {
  if (!target.realmId) throw new ContentNotFoundError();
  await classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
  const realm = classificationRealm(target.realmId);
  const verifyRealm = await prepareClassificationRead(deps, realm, { actor, deadline }, 'private', attempt);
  const { value } = await snapshot(deps, realm.id, { deadline }, (client) => classificationPolicy(client, realm));
  const { options, subjects } = assignments(value.fields, target.choiceIds);
  if (value.boardId !== target.boardId || options.length !== target.choiceIds.length) throw new ContentNotFoundError();
  if (value.revision !== policyRevision) throw new ProblemError('conflict');
  const verifySubjects = await prepareClassificationTargets(deps, actor, subjects, deadline, attempt);
  return async (tx: CommandTransaction) => {
    const home = await partitionReadClient(tx, partitionOf(realm.route));
    await verifyRealm(home);
    const current = await classificationPolicy(home, realm);
    if (current.boardId !== target.boardId || current.revision !== policyRevision) throw new ProblemError('conflict');
    await verifySubjects(tx);
  };
}

/** A public label is necessary but cannot stand in for this reader's current Subject access. */
export async function recipientEligibleSubjects(
  deps: ContentCommandDependencies,
  recipientId: string,
  visible: ReadonlySet<string>,
  deadline: number,
) {
  const eligible = new Set<string>();
  for (const id of visible) {
    const route = routeOf(id);
    if (route === null) continue;
    const resource = { id, route };
    const decisions = await accountStandingCheck(deps.access, {
      accountId: recipientId,
      action: 'subject:read',
      target: { ...resource, eligibility: subjectReadEligibility(resource) },
      context: { pool: deps.pool, deadline },
    });
    if (decisions[id]) eligible.add(id);
  }
  return eligible;
}

/** Verify all selected paths together. A hidden branch cannot disqualify an independent match. */
export async function watchScope(
  deps: ContentCommandDependencies,
  viewer: Viewer,
  target: Target,
  deadline: number,
): Promise<WatchScope | null> {
  if (!target.realmId) return null;
  const realm = classificationRealm(target.realmId);
  try {
    const admitted = async () => {
      if ('actor' in viewer) {
        await classificationGate(deps, viewer.actor, deadline, READ_CLASSIFICATIONS_ACTION);
        return true;
      }
      return (
        (await classificationWatchAdmission(viewer.recipientId, deps.pool, deps.clock(), deadline)) &&
        realmReadableByAccount(deps, viewer.recipientId, realm.id, { deadline })
      );
    };
    if (!(await admitted())) return null;
    const observe = async () => {
      const verify =
        'actor' in viewer
          ? await prepareClassificationRead(deps, realm, { actor: viewer.actor, deadline }, 'private')
          : undefined;
      return snapshot(deps, realm.id, { deadline }, async (client) => {
        await verify?.(client);
        return classificationPolicy(client, realm);
      });
    };
    const initial = await observe();
    const { fields, boardId, revision } = initial.value;
    if (boardId !== target.boardId) return null;
    const { options, subjects } = assignments(fields, target.choiceIds);
    if (!options.length) return null;
    // Require a publicly available subject label plus independent standing for the recipient.
    const actor = 'actor' in viewer ? viewer.actor : ({ kind: 'anonymous' } as const);
    const labels = await classificationLabels(deps, { actor, deadline }, subjects);
    const eligible =
      'recipientId' in viewer
        ? await recipientEligibleSubjects(deps, viewer.recipientId, labels.eligible, deadline)
        : labels.eligible;
    const names = new Map(labels.subjects.map((subject) => [subject.id, subject.name]));
    const choices = options.flatMap(({ field, option, path }) => {
      if (!path.every((id) => eligible.has(id))) return [];
      const name = option.subjectId ? names.get(option.subjectId) : option.label;
      return name ? [{ choiceId: option.id, name, fieldName: field.name }] : [];
    });
    if (!choices.length) return null;
    await labels.verify();
    const current = await observe();
    if (
      current.anchor.epoch !== initial.anchor.epoch ||
      current.value.boardId !== boardId ||
      current.value.revision !== revision
    )
      throw new ProblemError('dependency_unavailable');
    if (!(await admitted())) return null;
    return { choices, policyRevision: revision, incomplete: choices.length !== target.choiceIds.length };
  } catch (error) {
    if (
      error instanceof ContentNotFoundError ||
      error instanceof CommandNotFoundError ||
      error instanceof PlatformClosedError
    )
      return null;
    throw error;
  }
}

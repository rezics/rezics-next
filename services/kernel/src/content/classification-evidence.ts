import { PlatformClosedError } from '../access/contract/index.ts';
import { authoritativeTimeValue, type CommandAttempt } from '../command/command.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import { readActiveRealmHead } from '../community/active-realm-head.ts';
import type { AccessClient, Actor, Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { accessCheck, admitAnonymousGroups, admitGroup, commandAccessContext } from './access-port.ts';
import type { ContentBoardDependencies } from './boards.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { ContentNotFoundError } from './command-errors.ts';
import { prepareThreadSubjectReferences } from './thread-subject-references.ts';
import { validateFields, type ClassificationPolicy, type ClassificationField } from './discussion-classification.ts';
import type { DiscussionResponse } from './classification-schemas.ts';
import type { ReadContext } from './model.ts';
import policy from './classification-policy.sql';

export type ClassificationDependencies = ContentCommandDependencies & ContentBoardDependencies;
const anonymous = { kind: 'anonymous' } as const;

export function classificationRealm(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ContentNotFoundError();
  return { route, id };
}

export const READ_CLASSIFICATIONS_ACTION = 'realm:read_discussion_classifications';
export const CLASSIFY_THREAD_ACTION = 'thread:classify';
export const DISCUSSION_DIRECTORY_GROUP = 'realm_discussion_directory';

/** A closed group can admit a staff account. Public browsing also requires an actual opening. */
export function requireOpenDiscussionDirectory(
  deps: Pick<ContentCommandDependencies, 'pool' | 'clock'>,
  deadline: number,
) {
  return admitAnonymousGroups(deps.pool, [DISCUSSION_DIRECTORY_GROUP], deps.clock(), deadline);
}

// A public Realm may pass an ordinary access check on the anonymous floor.
// Private operations also demand this scope on the actual signed-in client.
export function requireClassificationReadScope(actor: Actor) {
  if (actor.kind !== 'account' || !actor.scopes.includes('realm:read')) throw new PlatformClosedError();
}

export function classificationGate(
  deps: ContentCommandDependencies,
  actor: Actor,
  deadline: number,
  clientAction: string,
) {
  requireClassificationReadScope(actor);
  return admitGroup({
    pool: deps.pool,
    access: () => deps.access,
    actor,
    group: 'realm_discussion_classification',
    clientAction,
    deadline,
    clock: deps.clock,
  });
}

export function policyOf(row: {
  classification_revision: number;
  classification_fields: unknown;
}): ClassificationPolicy {
  return { revision: row.classification_revision, fields: validateFields(row.classification_fields) };
}

export async function classificationPolicy(client: AccessClient, realm: Resource) {
  const row = await policy.run(client, { route: realm.route, realm_id: realm.id });
  if (!row) throw new ContentNotFoundError();
  return {
    boardId: row.board_id,
    answerMode: row.answer_mode,
    answerRevision: row.answer_revision,
    statusSinceRevision: row.status_since_revision,
    ...policyOf(row),
  };
}

/** Only a public endpoint requires a second, anonymous read. The actual visitor always needs current Realm access. */
export async function prepareClassificationRead(
  deps: ContentCommandDependencies,
  realm: Resource,
  context: ReadContext,
  audience: 'public' | 'private',
  attempt?: CommandAttempt,
) {
  if (audience === 'private') requireClassificationReadScope(context.actor);
  const scope = { pool: deps.pool, deadline: context.deadline };
  const request = attempt ? commandAccessContext(scope, attempt) : scope;
  const read = (actor: Actor) =>
    accessCheck(deps.access, actor, 'realm:read', { ...realm, eligibility: realmReadEligibility(realm) }, request);
  const viewer = await read(context.actor);
  const publicly = audience === 'public' && context.actor.kind !== 'anonymous' ? await read(anonymous) : undefined;
  return async (client: AccessClient) => {
    if (
      !(await allowRealmRead(viewer, client, attempt?.time)) ||
      (publicly && !(await allowRealmRead(publicly, client, attempt?.time)))
    )
      throw new ContentNotFoundError();
    const row = await readActiveRealmHead(client, {
      route: realm.route,
      id: realm.id,
      at: attempt ? authoritativeTimeValue(attempt.time) : deps.clock().toISOString(),
    });
    if (!row || (row.visibility !== 'public' && !(audience === 'private' && row.visibility === 'protected')))
      throw new ContentNotFoundError();
    return row;
  };
}

export async function prepareClassificationRealm(
  deps: ContentCommandDependencies,
  realm: Resource,
  context: ReadContext & { checkDelegation?: boolean },
  attempt?: CommandAttempt,
) {
  const verify = await prepareClassificationRead(deps, realm, context, 'private', attempt);
  const scope = { pool: deps.pool, deadline: context.deadline };
  const request = attempt ? commandAccessContext(scope, attempt) : scope;
  const manage = await accessCheck(deps.access, context.actor, 'realm:manage', realm, request);
  // The client scope alone cannot authorize filing someone else's discussion.
  // Only the private Thread editor and a delegated write need this exact Realm grant.
  const filing =
    context.checkDelegation && context.actor.kind === 'account' && context.actor.scopes.includes(CLASSIFY_THREAD_ACTION)
      ? await accessCheck(deps.access, context.actor, CLASSIFY_THREAD_ACTION, realm, request)
      : undefined;
  return async (client: AccessClient) => {
    const row = await verify(client);
    const owned = row.ownership_state === 'owned';
    const canManage = owned && (await manage(client, attempt?.time));
    const canFileForOthers = owned && !!(await filing?.(client, attempt?.time));
    return { canManage, canFileForOthers, visibility: row.visibility };
  };
}

export async function classificationLabels(
  deps: ContentCommandDependencies,
  context: ReadContext,
  ids: readonly string[],
  audience: 'public' | 'private' = 'private',
) {
  const subjects: DiscussionResponse['subjects'] = [];
  const eligible = new Set<string>();
  if (!ids.length) return { subjects, eligible, async verify() {} };
  const viewer = await readCurrentSubjectSummaries({ ...deps, ...context }, ids);
  const publicly =
    context.actor.kind === 'anonymous'
      ? viewer
      : await readCurrentSubjectSummaries({ ...deps, ...context, actor: anonymous }, ids);
  for (const id of ids) {
    const summary = viewer.summaries.get(id);
    const visible = publicly.summaries.get(id);
    const name = (audience === 'public' ? visible : summary)?.label?.value
      .trim()
      .slice(0, 512)
      .replace(/[\uD800-\uDBFF]$/u, '');
    if (
      summary?.id !== id ||
      visible?.id !== id ||
      !name ||
      !summary.label?.value.trim() ||
      !visible.label?.value.trim() ||
      visible.type !== summary.type
    )
      continue;
    subjects.push({ id, type: summary.type, name });
    eligible.add(id);
  }
  return {
    subjects,
    eligible,
    async verify() {
      await viewer.verify();
      if (publicly !== viewer) await publicly.verify();
    },
  };
}

// Retain only the repair metadata for a hidden Subject. Local instructions can also name the missing item.
export function disclosedFields(
  fields: ClassificationField[],
  visible: ReadonlySet<string>,
  available: ReadonlySet<string>,
  repairing: boolean,
) {
  return fields.map((field) => ({
    ...field,
    options: field.options.map((option) => {
      if (option.subjectId && !visible.has(option.subjectId)) {
        const { subjectId, description, ...slot } = option;
        return slot;
      }
      // Only the policy editor may keep a surviving child's own instructions while
      // repairing its parent. Other readers require the whole path to be usable.
      if (!repairing && option.description && !available.has(option.id)) {
        const { description, ...rest } = option;
        return rest;
      }
      return option;
    }),
  }));
}

export async function prepareClassificationTargets(
  deps: ContentCommandDependencies,
  actor: Actor,
  ids: readonly string[],
  deadline: number,
  attempt: CommandAttempt,
) {
  if (ids.length === 0) return async (_client: AccessClient) => {};
  const labels = await classificationLabels(deps, { actor, deadline }, ids);
  if (labels.eligible.size !== ids.length) throw new ContentNotFoundError();
  await labels.verify();
  const viewer = await prepareThreadSubjectReferences(deps, actor, ids, deadline, attempt);
  const publicly = await prepareThreadSubjectReferences(deps, anonymous, ids, deadline, attempt);
  return async (client: AccessClient) => {
    if (!(await viewer(client, attempt.time)) || !(await publicly(client, attempt.time)))
      throw new ContentNotFoundError();
  };
}

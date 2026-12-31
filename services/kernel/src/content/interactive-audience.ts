import { INTERACTIVE_POST_SCOPES, PlatformClosedError } from '../access/contract/index.ts';
import {
  authoritativeTimeValue,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readContentAnchors } from './partition-anchors.ts';
import pilotTargets from './interactive-audience-targets.sql';
import type { Access, AccessClient, Actor, PrepareReadDecisionsInput, ReadDecisions } from '../request/access.ts';
import {
  accessClock,
  admitGroup,
  authorizeExposureGroup,
  commandAccessContext,
  prepareReadDecisions,
  viewerActionReadTime,
} from './access-port.ts';
import type { ContentReadDependencies } from './reads.ts';
import type { RealmSubjectReadContext } from './realm-subject-disclosure-work.ts';

const group = 'interactive_post_read';

/** An additional audience ceiling on the entire Thread, independent of its current
 * revision, publication place, visibility and ordinary resource permissions. */
export async function canReadInteractivePilot(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  context: RealmSubjectReadContext & { readonly time?: AuthoritativeTime },
): Promise<boolean> {
  const { actor, deadline, work, time } = context;
  const clientAction = INTERACTIVE_POST_SCOPES[group];
  if (actor.kind !== 'account' || !actor.scopes.includes(clientAction)) return false;
  try {
    await admitGroup({
      pool: dependencies.pool,
      access: () => dependencies.access,
      actor,
      group,
      clientAction,
      deadline,
      clock: accessClock(dependencies.access),
      ...(work ? { work } : {}),
      ...(time ? { time } : {}),
    });
    return true;
  } catch (error) {
    if (error instanceof PlatformClosedError) return false;
    throw error;
  }
}

export type ThreadReadDecisions = ReadDecisions & {
  allowsPilot(client: AccessClient, actor: Actor): Promise<boolean>;
};

/** Keep the native handle's exact actor, context and instant. The direct grant
 * is checked in each candidate snapshot, without a nested pool checkout. */
export async function prepareThreadReadDecisions(
  access: Access,
  input: PrepareReadDecisionsInput,
): Promise<ThreadReadDecisions> {
  const prepared = await prepareReadDecisions(access, input);
  const { actor, context, time } = input;
  return {
    ...prepared,
    decide: (client, batch, at) => prepared.decide(client, batch, time ?? at),
    async allowsPilot(client, reader) {
      const clientAction = INTERACTIVE_POST_SCOPES[group];
      if (reader !== actor || actor.kind !== 'account' || !actor.scopes.includes(clientAction)) return false;
      return authorizeExposureGroup({
        access,
        actor,
        group,
        clientAction,
        context,
        at: authoritativeTimeValue(viewerActionReadTime(access, context)),
        client,
      });
    },
  };
}

type Target = Readonly<{ kind: string; id: string }>;

/** Resolve the immutable audience even when the current head has been erased. */
async function retainedPilotTargets(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  context: RealmSubjectReadContext,
  targets: readonly Target[],
): Promise<ReadonlySet<string>> {
  if (targets.length > 100) throw new RangeError('At most 100 Content references');
  const keys = targets.flatMap(({ kind, id }) => {
    if (kind !== 'thread' && kind !== 'post' && kind !== 'media') return [];
    const route = routeOf(id);
    if (route === null) throw new RangeError('Invalid Content target');
    return [{ route, id, kind }];
  });
  if (!keys.length) return new Set();
  const pilots = await withBoundedReadOnlyTransaction(dependencies.pool, context.deadline, async (client) => {
    await readContentAnchors(client, [...new Set(keys.map(({ route }) => partitionOf(route)))]);
    return nativeSourceQuery(client, pilotTargets, { keys: jsonArrayParameter(keys) });
  });
  return new Set(pilots.map(({ kind, id }) => `${kind}/${id}`));
}

export async function concealedPilotTargets(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  context: RealmSubjectReadContext,
  targets: readonly Target[],
): Promise<ReadonlySet<string>> {
  const pilots = await retainedPilotTargets(dependencies, context, targets);
  return !pilots.size || (await canReadInteractivePilot(dependencies, context)) ? new Set() : pilots;
}

/** Trash owns a retained deletion ID. Keep the audience check on the same
 * snapshot as the native preview or restore, including a receipt replay. */
export async function prepareRetainedPilot(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  context: RealmSubjectReadContext,
  target: Target,
  attempt?: CommandAttempt,
) {
  if (!(await retainedPilotTargets(dependencies, context, [target])).size) return null;
  const base = { pool: dependencies.pool, deadline: context.deadline };
  return prepareThreadReadDecisions(dependencies.access, {
    actor: context.actor,
    actions: new Set(['post:read']),
    context: attempt ? commandAccessContext(base, attempt) : base,
    ...(attempt && { time: attempt.time }),
  });
}

export function guardPilotRestoration(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  context: RealmSubjectReadContext,
  target: Target,
  base: CommandAuthorization,
): CommandAuthorization {
  let pilot: ThreadReadDecisions | null = null;
  return {
    ...base,
    async prepare(attempt) {
      pilot = await prepareRetainedPilot(dependencies, context, target, attempt);
      return base.prepare?.(attempt);
    },
    async authorize(client, attempt, evidence) {
      if (pilot && !(await pilot.allowsPilot(client, context.actor))) throw base.denied();
      return base.authorize(client, attempt, evidence);
    },
  };
}

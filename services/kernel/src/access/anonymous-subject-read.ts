import { decidePolicy, type PolicyCatalogue } from '@rezics/access';
import type { AccessClient, ReadDecisions } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';

export const ANONYMOUS_SUBJECT_OBSERVATION_LIMIT = 200;

export type AnonymousSubjectReadObservation = Readonly<{
  ids: readonly string[];
  at: string;
  live: boolean;
}>;
export type AnonymousSubjectDecision = (
  ids: readonly string[],
  visible: ReadonlySet<string>,
) => ReadonlyMap<string, boolean> | undefined;
export type AnonymousSubjectRead = Readonly<{
  read<Row, Result>(
    client: AccessClient,
    load: (
      client: AccessClient,
      databaseDeadline: string,
    ) => Promise<{ row: Row; observation?: AnonymousSubjectReadObservation }>,
    close: (row: Row, decide?: AnonymousSubjectDecision) => Promise<Result>,
  ): Promise<Result>;
}>;

const installed = new WeakMap<ReadDecisions, AnonymousSubjectRead>();
const noGrants = { actionGrant: false, resourceRoleGrant: false, ownAccount: false, authenticatedBenefit: false };
const noGlobalGrants = { actionGrant: null, resourceRoleGrant: null, ownAccount: null, authenticatedBenefit: null };

/** Compose after the caller's materialized snapshot inputs. Both operands are native SQL expressions. */
export function anonymousSubjectObservationSql(ids: string, deadline: string) {
  return `jsonb_build_object('ids',${ids}, 'at',transaction_timestamp()::text,
    'live',clock_timestamp() < ${deadline}::timestamptz)`;
}

/** Public Subject points and batches use the same native policy. */
export function anonymousSubjectPolicy(catalogue: PolicyCatalogue) {
  const action = catalogue.actionByName['subject:read'];
  if (
    !action ||
    action.authority !== 'resource' ||
    action.globalReach ||
    !action.resourceTypes.includes('semantic.subject')
  )
    return;
  return (publicFloor: boolean) =>
    decidePolicy(
      catalogue,
      {
        action: 'subject:read',
        resourceType: 'semantic.subject',
        mode: 'ordinary',
        anonymous: true,
        hasPrincipal: false,
        authenticatedBenefit: false,
      },
      {
        standing: true,
        assignment: true,
        deadlineLive: true,
        scope: false,
        localDenial: false,
        publicFloor,
        actor: noGrants,
        global: { denial: null, actor: noGlobalGrants },
      },
    ).decision === 'allow';
}

/** The unmetered anonymous formula has no principal, assignment, grant rows or explicit branch. */
export function installAnonymousSubjectRead(
  handle: ReadDecisions,
  catalogue: PolicyCatalogue,
  deadline: number,
  databaseDeadline: string,
) {
  const allowed = anonymousSubjectPolicy(catalogue);
  if (!allowed) return;
  // Most observations have a single floor. Evaluate the other only if it
  // actually occurs within this prepared handle's lifetime.
  let publicResult: boolean | undefined;
  let hiddenResult: boolean | undefined;
  installed.set(handle, {
    async read(client, load, close) {
      // The owner retains the caller's read lifetime even if this packet cannot use Access.
      const { row, observation } = await load(client, databaseDeadline);
      if (!observation) return close(row);
      const observed = new Set(observation.ids);
      let usable = true;
      try {
        return await close(row, (ids, visible) => {
          if (
            !usable ||
            ids.length < 1 ||
            ids.length > ANONYMOUS_SUBJECT_OBSERVATION_LIMIT ||
            observation.ids.length !== ids.length ||
            observed.size !== ids.length ||
            new Set(ids).size !== ids.length ||
            ids.some((id) => routeOf(id) === null || !observed.has(id))
          )
            return;
          usable = false;
          requireAccessDeadline(deadline);
          if (observation.live !== true || !Number.isFinite(Date.parse(observation.at)))
            throw new AccessUnavailableError('overloaded');
          return new Map(
            ids.map((id) => [
              id,
              visible.has(id) ? (publicResult ??= allowed(true)) : (hiddenResult ??= allowed(false)),
            ]),
          );
        });
      } finally {
        usable = false;
      }
    },
  });
}

export function forwardAnonymousSubjectRead(inner: ReadDecisions, outer: ReadDecisions) {
  const read = installed.get(inner);
  if (read) installed.set(outer, read);
}

export function anonymousSubjectRead(handle: ReadDecisions) {
  return installed.get(handle);
}

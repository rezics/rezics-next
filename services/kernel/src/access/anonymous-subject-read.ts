import { decidePolicy, type PolicyCatalogue } from '@rezics/access';
import { accessEvidenceDeadline } from './evidence-deadline.ts';
import { hasLiveCommandTransaction } from '../command/command.ts';
import type { Access, Actor, AccessClient, ReadDecisions } from '../request/access.ts';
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
  let byVisibility: Readonly<{ visible: boolean; hidden: boolean }> | undefined;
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
          const outcomes = (byVisibility ??= { visible: allowed(true), hidden: allowed(false) });
          return new Map(ids.map((id) => [id, visible.has(id) ? outcomes.visible : outcomes.hidden]));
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

type PublicSubjectPolicy = {
  catalogue: PolicyCatalogue;
  clock(): Date;
  ordinary(): boolean;
};
const nativePolicies = new WeakMap<object, PublicSubjectPolicy>();
const exactReaders = new WeakMap<
  Access,
  PublicSubjectPolicy & Pick<Access, 'prepare' | 'authorize' | 'prepareReadDecisions'>
>();

export function installPublicSubjectPolicy(owner: object, policy: PublicSubjectPolicy) {
  nativePolicies.set(owner, policy);
}

export function bindPublicSubjectPolicy(access: Access, owner: object) {
  const policy = nativePolicies.get(owner);
  if (policy && access.prepare && access.prepareReadDecisions)
    exactReaders.set(access, {
      ...policy,
      prepare: access.prepare,
      authorize: access.authorize,
      prepareReadDecisions: access.prepareReadDecisions,
    });
}

function publicReader(access: Access, actor: Actor) {
  const native = exactReaders.get(access);
  if (
    !native ||
    actor.kind !== 'anonymous' ||
    !native.ordinary() ||
    native.prepare !== access.prepare ||
    native.authorize !== access.authorize ||
    native.prepareReadDecisions !== access.prepareReadDecisions
  )
    return;
  const policy = anonymousSubjectPolicy(native.catalogue);
  if (!policy) return;
  return { native, policy };
}

/** Expose the installed catalogue only while the ordinary native callbacks still own this guest. */
export function ordinaryGuestCatalogue(access: Access, actor: Actor) {
  const reader = publicReader(access, actor);
  if (reader && Number.isFinite(reader.native.clock().getTime())) return reader.native.catalogue;
}

/** The only guest policy admitted across Collection slices. Check the two outcomes
 * even when the current slice has no Subject points to authorize. */
export function hasPublicCollectionReader(access: Access, actor: Actor) {
  const current = publicReader(access, actor);
  return (
    !!current && Number.isFinite(current.native.clock().getTime()) && current.policy(true) && !current.policy(false)
  );
}

/** A fresh, single-statement public projection can admit all of its named
 * Subject points at the materialized observation. Only the native app owns
 * this profile. Private, compiled, explicit and custom policies use the
 * complete preparation and independent verification machinery. */
export function preparePublicSubjectObservation(access: Access, actor: Actor, deadline: number) {
  const current = publicReader(access, actor);
  if (!current) return;
  const { native, policy } = current;
  const start = Date.now();
  const expires = accessEvidenceDeadline(deadline);
  if (!Number.isFinite(native.clock().getTime())) throw new TypeError('Invalid command clock');
  let used = false;
  // One receipt can authorize either a complete representation or its individual
  // current points. A refused receipt never supplies partial denials.
  const decide = (
    client: AccessClient,
    ids: readonly string[],
    visible: ReadonlySet<string>,
    observation: { at: string; checkedAt: string },
  ) => {
    if (used) return;
    used = true;
    requireAccessDeadline(expires);
    const databaseAt = Date.parse(observation.at);
    const checkedAt = Date.parse(observation.checkedAt);
    if (
      Date.now() < start ||
      !Number.isFinite(databaseAt) ||
      !Number.isFinite(checkedAt) ||
      checkedAt < databaseAt ||
      checkedAt >= databaseAt + expires - start
    )
      throw new AccessUnavailableError('deadline');
    if (
      !ids.length ||
      ids.length > ANONYMOUS_SUBJECT_OBSERVATION_LIMIT ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => routeOf(id) === null) ||
      hasLiveCommandTransaction(client) ||
      actor.kind !== 'anonymous' ||
      native.prepare !== access.prepare ||
      native.authorize !== access.authorize ||
      native.prepareReadDecisions !== access.prepareReadDecisions ||
      !native.ordinary()
    )
      return;
    const disclosed = policy(true);
    const hidden = policy(false);
    return new Map(ids.map((id) => [id, visible.has(id) ? disclosed : hidden]));
  };
  return {
    expires,
    decide,
    close(...args: Parameters<typeof decide>) {
      const decisions = decide(...args);
      return !!decisions && [...decisions.values()].every(Boolean);
    },
  };
}

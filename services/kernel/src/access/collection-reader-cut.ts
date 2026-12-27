import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { hasNativeRealmRoleReader } from '../community/native-realm-role-reader.ts';
import { authoritativeTimeValue, withNativeReadTime } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { appendSql } from '../database/pg-parameters.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { guestCollectionLive } from './collection-guest.ts';
export { guestCollectionAuthority } from './collection-guest.ts';
import { hasPublicCollectionReader } from './anonymous-subject-read.ts';
import { verifiedKernelExpiry } from './approved-identity.ts';
import viewerRead from './collection-reader-cut.sql';
import { readCollectionRoles, type CollectionRoles } from './collection-reader-roles.ts';
import type { AccessWorkDimensions } from './contract/bounds.ts';
import { accessRoot } from './derived-access.ts';
import { accessEvidenceDeadline } from './evidence-deadline.ts';
import { carryExpiry } from './identity-expiry.ts';
import { privateSubjectReader } from './private-subject-reader.ts';
import { readResourceDenialFrontier } from './resource-denial-frontier.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';

const action = 'subject:read';
const guestBasis = createHash('sha256').update('collection-guest-v1:subject:read:visible').digest('base64url');

type BatchProfile = {
  source: object | undefined;
  root: Access;
  actor: Actor;
  pool: Pool;
  deadline: number;
  clock: KernelClock;
  latest: number;
  viewer: string | null;
  roles: CollectionRoles | null;
};
const profiles = new WeakMap<object, BatchProfile>();

function currentReader(profile: BatchProfile) {
  const { actor, root, pool, deadline, viewer, roles } = profile;
  if (Date.now() >= deadline) return false;
  if (viewer === null) return hasPublicCollectionReader(root, actor) && guestCollectionLive(profile.source, profile);
  if (actor.kind !== 'account') return false;
  const reader = privateSubjectReader(root, actor, pool);
  return !!reader && (!roles || hasNativeRealmRoleReader(reader.realmRoles, pool));
}

function bindCut(profile: BatchProfile, basis: string, validUntil: number) {
  const cut = Object.freeze({
    basis,
    validUntil,
    get latest() {
      return profile.latest;
    },
    current: () => currentReader(profile),
  });
  if (profile.source) profiles.set(cut, profile);
  return cut;
}

/** A cut is local to its original verified actor. The returned inputs constrain an independent
 * native observation. Neither the watermark nor a copy of the cut can supply them.
 */
export function collectionBatchProfile(
  cut: Readonly<{ validUntil: number }>,
  source: object,
  access: Access,
  actor: Actor,
  pool: Pool,
  time: number,
) {
  const profile = profiles.get(cut);
  if (
    !profile ||
    profile.source !== source ||
    profile.root !== access ||
    profile.actor !== actor ||
    profile.pool !== pool
  )
    return;
  const now = profile.clock().getTime();
  if (!(profile.latest <= time && time <= now && now < cut.validUntil)) return;
  if (!currentReader(profile)) return;
  profile.latest = time;
  return profile.roles;
}

/** Embed the same live account point in the owner's sealed header or range.
 * Only a genuine cut can bind the latter to the reader observed by coverage. */
export function collectionViewerPoint(
  access: Access,
  actor: AccountActor,
  pool: Pool,
  source: object,
  time: number,
  cut?: Readonly<{ validUntil: number }>,
) {
  const reader = privateSubjectReader(access, actor, pool);
  const route = routeOf(actor.accountId);
  if (!reader || route === null || Date.now() >= reader.deadline || !Number.isFinite(time)) return;
  const roles = cut && collectionBatchProfile(cut, source, access, actor, pool, time);
  if (cut && roles === undefined) return;
  const at = new Date(time).toISOString();
  return {
    at,
    viewer: cut && (profiles.get(cut)?.viewer ?? undefined),
    hasGroups: !!roles,
    append(values: unknown[]) {
      return appendSql(
        values,
        viewerRead.sql.trimEnd().replace(/;$/, ''),
        nativeQueryValues(viewerRead, {
          at,
          route,
          partition_no: partitionOf(route),
          account_id: actor.accountId,
          floor: BigInt(reader.floor),
          account_version: reader.accountVersion,
        }),
      );
    },
  };
}

// Five viewer points, then denial source, recipient bucket and the next start and end.
// Include transaction control and a possible rollback after a failed commit.
const cutWork: AccessWorkDimensions = Object.freeze({
  candidateKeys: 0,
  identityMetadataRows: 0,
  nativePoints: 9,
  nativeRows: 32,
  emptySeeks: 5,
  witnessKeys: 2,
  statements: 5,
  bytes: 8192,
});

/** Change evidence for an ordinary Subject reader. Every pair still needs current disclosure. */
export async function readCollectionReaderCut(
  access: Access,
  actor: Actor,
  context: { pool: Pool; deadline: number; source?: object; charge(work: AccessWorkDimensions): void },
  clock: KernelClock,
) {
  const { pool, deadline } = context;
  const root = accessRoot(access);
  if (!Number.isFinite(deadline)) return null;
  if (actor.kind === 'anonymous') {
    // No principal, role or timed grant. Only the request lifetime bounds this
    // policy observation. Each point batch has a separate one-use, shorter receipt.
    requireAccessDeadline(deadline);
    if (!hasPublicCollectionReader(root, actor)) return null;
    const validUntil = carryExpiry(deadline, clock, 'kernel');
    const latest = clock().getTime();
    if (!Number.isFinite(validUntil) || !(latest < validUntil)) return null;
    return bindCut(
      { source: context.source, root, actor, pool, deadline, clock, latest, viewer: null, roles: null },
      guestBasis,
      validUntil,
    );
  }
  const reader = privateSubjectReader(root, actor, pool);
  const route = routeOf(actor.accountId);
  if (!reader || route === null) return null;
  const until = accessEvidenceDeadline(Math.min(deadline, reader.deadline));
  const initialExpiry = verifiedKernelExpiry(root, actor, context);
  context.charge(cutWork);
  const observed = await withBoundedReadOnlyTransaction(
    pool,
    until,
    (client) => {
      const input: Omit<(typeof viewerRead)['~reylo']['input'], 'at'> = {
        partition_no: partitionOf(route),
        route,
        account_id: actor.accountId,
        floor: BigInt(reader.floor),
        account_version: reader.accountVersion,
      };
      return withNativeReadTime(
        client,
        viewerRead,
        input,
        { clock, name: 'access_collection_reader_cut_v2' },
        async ({ viewer, hasGroups }, at) => {
          const time = Date.parse(authoritativeTimeValue(at));
          if (!viewer || typeof hasGroups !== 'boolean' || !Number.isFinite(time) || time >= initialExpiry) return null;
          let roles: CollectionRoles | null = null;
          if (hasGroups) {
            if (!hasNativeRealmRoleReader(reader.realmRoles, pool)) return null;
            roles = await readCollectionRoles(client, actor.accountId, authoritativeTimeValue(at), (cost) =>
              context.charge(cost),
            );
            if (!roles || time >= (roles.validUntil ?? Infinity)) return null;
          }
          const members = roles?.active ?? [];
          // One additional recipient bucket and two temporal seeks per active Realm member.
          if (members.length)
            context.charge({
              ...cutWork,
              statements: 0,
              nativePoints: 3 * members.length,
              nativeRows: 24 * members.length,
              emptySeeks: 3 * members.length,
              witnessKeys: members.length,
              bytes: 256 * members.length,
            });
          const denial = await readResourceDenialFrontier(client, {
            subjects: [
              { kind: 'account', id: actor.accountId },
              ...members.map((id) => ({ kind: 'realm', id, role: 'member' }) as const),
            ],
            action,
            at,
          });
          return denial && { viewer, denial, time, roles };
        },
      );
    },
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
  if (!observed) return null;
  requireAccessDeadline(until);
  const { viewer, denial, time, roles } = observed;
  const validUntil = Math.min(
    initialExpiry,
    verifiedKernelExpiry(root, actor, context),
    denial.validUntil ?? Infinity,
    roles?.validUntil ?? Infinity,
  );
  const now = clock().getTime();
  if (!Number.isFinite(validUntil) || !(time <= now && now < validUntil)) return null;

  // A scheduled denial can start or lift without a write. Bind its next transition independently
  // of the current credential's remaining life, which can change on every authorized request.
  const basis = createHash('sha256')
    .update(
      JSON.stringify([
        'collection-reader-v1',
        action,
        actor.accountId,
        actor.clientId,
        actor.requestedBy,
        actor.authnEpoch,
        [...new Set(actor.scopes)].sort(),
        reader.accountVersion,
        reader.floor,
        viewer,
        ...(roles ? [roles.witness] : []),
        denial.epoch,
        denial.validUntil,
      ]),
    )
    .digest('base64url');
  return bindCut(
    { source: context.source, root, actor, pool, deadline, clock, latest: time, viewer, roles },
    basis,
    validUntil,
  );
}

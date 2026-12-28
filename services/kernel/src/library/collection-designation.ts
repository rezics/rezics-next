import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { COLLECTION_TYPE, type CollectionCapability } from '@rezics/definitions';
import type {
  CollectionDesignation,
  CollectionDesignationChange,
  DesignationPurpose,
} from '@rezics/operations/collection-designation';
import type { KernelClock } from '../clock.ts';
import {
  mintReadTime,
  noEffect,
  principalCommandIdentity,
  releaseOperationalTime,
  runCommand,
  type AuthoritativeTime,
  type CommandAttempt,
} from '../command/command.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, type Access, type AccessClient, type Actor } from '../request/access.ts';
import { partitionOf, routeOf, newId } from '../route/route.ts';
import { catalogueDesignation } from '../semantic/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { readAccountDiscoverySummaries, resourceAuthorization } from './access-port.ts';
import { collectionCapabilities } from './collection-capabilities.ts';
import { createCollectionReads } from './collection-reads.ts';
import { collectionReadEligibility, type CollectionReadObservation } from './collection-read-eligibility.ts';
import header from './collection-reads-collection.sql';
import read from './collection-designation-read.sql';
import write from './collection-designation-write.sql';

export type DesignationDependencies = {
  pool: Pool;
  access: Access;
  routeKey: Uint8Array;
  tokens: KeyRing;
  clock: KernelClock;
  deadline: number;
};
type Target = { route: number; id: string; catalogue: boolean };
type Issuer = NonNullable<CollectionDesignation['designation']>['issuer'];
type Descriptor = {
  type: string;
  revision: number;
  capabilities: readonly CollectionCapability[];
  direction: 'forward' | 'inverse';
};
type ReadTarget = (client: AccessClient, time?: AuthoritativeTime) => Promise<Descriptor>;

export function designationTarget(id: string, catalogue: boolean): Target {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('not_found');
  return { route, id, catalogue };
}

/** A platform editor can record an official release. A curator can designate their own selection. */
function designationPurposesFor(target: Descriptor): DesignationPurpose[] {
  const choices: DesignationPurpose[] = ['collection'];
  for (const role of ['playlist', 'series', 'album'] as const) {
    if (target.capabilities.includes(role)) choices.push(role);
  }
  if (target.type === 'schema:MusicRelease' && target.capabilities.includes('album')) choices.push('release');
  // An incoming relationship changes on the member's revision. It cannot certify the container's order.
  if (target.direction === 'forward' && target.capabilities.some((c) => c === 'series' || c === 'reading'))
    choices.push('order');
  return choices;
}

function address({ route, id, catalogue }: Target) {
  return { route, target_id: id, catalogue };
}

async function curatorIdentity(deps: DesignationDependencies, accountId: string): Promise<Issuer | null> {
  const accounts = await readAccountDiscoverySummaries({ ...deps, actor: { kind: 'anonymous' } }, [accountId], {
    context: 'verified-agent',
  });
  const agent = accounts.get(accountId)?.verifiedAgent;
  if (!agent || (agent.type !== 'schema:Person' && agent.type !== 'schema:Organization')) return null;
  return { kind: 'agent', id: agent.id, label: agent.label };
}

function snapshot<T>(
  deps: DesignationDependencies,
  target: Target,
  body: (client: AccessClient, time: AuthoritativeTime) => Promise<T>,
) {
  return withBoundedReadOnlyTransaction(deps.pool, deps.deadline, async (client) => {
    await partitionReadClient(client, partitionOf(target.route));
    const time = await mintReadTime(client, deps.clock);
    try {
      return await body(client, time);
    } finally {
      releaseOperationalTime(time);
    }
  });
}

/** Keep the issuer check off the target transaction. The same target, public visibility and reader
 * authorization must survive that observation before returning a badge or releasing a receipt. */
async function prepareDesignation(deps: DesignationDependencies, actor: Actor, target: Target) {
  const { route, id } = target;
  if (target.catalogue) {
    const readTarget: ReadTarget = await catalogueDesignation.prepare(deps, actor, target);
    return { readTarget, issuer: { kind: 'global' } as const, owner: true };
  }
  const row = await createCollectionReads(deps).readStoredHeader(actor, id, deps.deadline);
  if (!row || row.visibility !== 'public' || row.membershipKind !== 'curated' || row.builtinKind !== null)
    throw new ProblemError('not_found');
  const admitted = await catalogueDesignation.curatedCapabilities(deps);
  const issuer = row.curatorAccountId ? await curatorIdentity(deps, row.curatorAccountId) : null;
  const observation: CollectionReadObservation = { seen: false, row: null };
  const check = await accessCheck(
    deps.access,
    actor,
    'collection:read',
    { route, id, eligibility: collectionReadEligibility({ route, id }, observation) },
    { pool: deps.pool, deadline: deps.deadline },
  );
  const readTarget: ReadTarget = async (client, time) => {
    const allowed = await check(client, time);
    if (observation.failure) throw observation.failure.error;
    if (!allowed) throw new ProblemError('not_found');
    const current = observation.seen ? observation.row : await nativeSourceQuery(client, header, { route, id });
    if (
      !current ||
      current.state !== 'active' ||
      current.visibility !== 'public' ||
      current.curatorAccountId !== row.curatorAccountId ||
      current.membershipKind !== 'curated' ||
      current.builtinKind !== null
    )
      throw new ProblemError('not_found');
    const capabilities = collectionCapabilities(current.capabilities).filter((capability) =>
      admitted.includes(capability),
    );
    return { type: COLLECTION_TYPE, revision: current.revision, capabilities, direction: 'forward' };
  };
  const owner =
    actor.kind === 'account' &&
    actor.accountId === row.curatorAccountId &&
    (actor.requestedBy === null || actor.requestedBy === actor.accountId);
  return { readTarget, issuer, owner };
}

function authority(target: Target) {
  if (target.catalogue)
    return { action: 'context:adopt', readAction: 'subject:read', anchor: catalogueDesignation.anchor };
  const { id, route } = target;
  return {
    action: 'collection:update',
    readAction: 'collection:read',
    anchor: {
      resource: { route, id },
      async validate(client: AccessClient) {
        const row = await nativeSourceQuery(client, header, { route, id });
        return (
          row?.state === 'active' &&
          row.visibility === 'public' &&
          row.membershipKind === 'curated' &&
          row.builtinKind === null
        );
      },
    },
  };
}

export async function readCollectionDesignation(
  deps: DesignationDependencies,
  actor: Actor,
  target: Target,
): Promise<CollectionDesignation> {
  const { readTarget, issuer, owner } = await prepareDesignation(deps, actor, target);
  const { action, readAction, anchor } = authority(target);
  const manage =
    actor.kind === 'account' && issuer && owner && actor.scopes.includes(action) && actor.scopes.includes(readAction)
      ? await accessCheck(deps.access, actor, action, anchor.resource, { pool: deps.pool, deadline: deps.deadline })
      : undefined;
  return snapshot(deps, target, async (client, time) => {
    const descriptor = await readTarget(client, time);
    const canManage =
      !!manage && (!target.catalogue || (await anchor.validate(client, time))) && (await manage(client, time));
    const row = await nativeSourceQuery(client, read, address(target));
    const purposes = designationPurposesFor(descriptor);
    const purpose = purposes.find((item) => item === row?.purpose);
    const designation =
      issuer &&
      row &&
      purpose &&
      row.targetRevision === descriptor.revision &&
      row.issuerId === (issuer.kind === 'agent' ? issuer.id : null)
        ? { issuer, purpose }
        : null;
    return {
      targetRevision: descriptor.revision,
      revision: (canManage || designation) && row ? row.revision : null,
      purposes,
      canManage,
      designation,
    };
  });
}

export async function changeCollectionDesignation(
  deps: DesignationDependencies,
  actor: Actor,
  target: Target,
  input: CollectionDesignationChange,
  key: string,
) {
  if (actor.kind !== 'account') throw new ProblemError('authentication_required');
  const { pool, clock, access, deadline } = deps;
  const partition = partitionOf(target.route);
  const { action, readAction, anchor } = authority(target);
  if (!actor.scopes.includes(action) || !actor.scopes.includes(readAction)) throw new ProblemError('forbidden');
  const grant = resourceAuthorization({ action, anchor, access, actor, context: { pool, deadline, partition } });
  const observations = new WeakMap<CommandAttempt, Awaited<ReturnType<typeof prepareDesignation>>>();
  const { purpose, targetRevision, revision } = input;
  const digest = createHash('sha256')
    .update(JSON.stringify([target.catalogue, target.id, purpose, targetRevision, revision]))
    .digest();
  const next = newId(target.route);
  let descriptor: Descriptor;
  let issuerId: string | null;
  return runCommand<{ revision: string | null }>(
    pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      clock,
      deadline,
      receipt: { kind: 'library.collection.designate', key, digest },
      authorization: {
        ...grant,
        async prepare(attempt) {
          const observation = await prepareDesignation(deps, actor, target);
          if (!observation.owner || !observation.issuer) throw new ProblemError('forbidden');
          observations.set(attempt, observation);
          return grant.prepare?.(attempt);
        },
        async authorize(tx, attempt, evidence) {
          const mode = await grant.authorize(tx, attempt, evidence);
          const observation = observations.get(attempt);
          if (!observation?.issuer) throw new ProblemError('forbidden');
          descriptor = await observation.readTarget(tx, attempt.time);
          issuerId = purpose && observation.issuer.kind === 'agent' ? observation.issuer.id : null;
          return mode;
        },
      },
    },
    async (tx) => {
      const previous = await nativeSourceQuery(tx, read, address(target));
      if (descriptor.revision !== targetRevision || (previous?.revision ?? null) !== revision)
        throw new ProblemError('precondition_failed');
      if (purpose !== null && !designationPurposesFor(descriptor).includes(purpose))
        throw new ProblemError('invalid_request');
      if (
        (!previous && purpose === null) ||
        (previous &&
          previous.purpose === purpose &&
          previous.issuerId === issuerId &&
          previous.targetRevision === targetRevision)
      )
        return noEffect({ revision });
      const changed = await nativeSourceQuery(tx, write, {
        ...address(target),
        target_revision: targetRevision,
        expected_revision: revision,
        revision_id: next,
        purpose,
        issuer_id: issuerId,
      });
      if (!changed) throw new ProblemError('precondition_failed');
      return {
        value: { revision: next },
        events: [
          {
            type: 'com.rezics.library.collection.designation.changed.v1',
            subject: target.id,
            data: { targetId: target.id, catalogue: target.catalogue },
          },
        ],
      };
    },
  );
}

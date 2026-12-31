import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  COMMAND_HISTORY_KINDS,
  encodeLocator,
  unionHistoryScope,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryLocator,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../history/contract/index.ts';
import { routeOf } from '../route/contract.ts';
import { COLLECTION_PUBLICATION_WORKFLOW } from './contract/index.ts';
import { publicationAuthority, publicationCommands } from './collection-publication-history.ts';
import byEvent from './erasure-publication-by-event.sql';
import delivery from './erasure-publication-delivery.sql';
import origin from './erasure-publication-origin.sql';
import release from './erasure-publication-release.sql';
import roles from './erasure-publication-roles.sql';

const updated = 'com.rezics.library.collection.updated.v1';
const listing = 'com.rezics.library.collection.listing.changed.v1';
const requested = 'com.rezics.library.collection.publication-requested.v1';
const consumers = {
  [updated]: ['content_feed_activity'],
  [listing]: ['content_feed_activity', 'library_collection_listing'],
  [requested]: ['library_collection_publication_receive'],
} as const;
type Slot = keyof typeof consumers;
type Kind = (typeof publicationCommands)[number];
type Receipt = Extract<HistoryLocator, { artifactType: 'command-receipt/v1' }>;
const missing = { ready: false, gap: 'library-publication-source-unavailable' } as const;

function storageKey(key: Receipt) {
  return 'rk1.' + key.keyVersion + '.' + Buffer.from(key.keyToken, 'hex').toString('base64url');
}

/** Resolve mixed event names through the unique basis transaction, never
 * through the Collection's current owner or most recent publication. */
async function commandFor(tx: HistoryTransaction, artifact: HistoryArtifact, actorId: string) {
  const { locator, partition } = artifact;
  if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== partition) return;
  if (locator.artifactType === 'command-receipt/v1') {
    const kind = publicationCommands.find((name) => COMMAND_HISTORY_KINDS[name] === locator.commandKindId);
    if (kind && locator.keyVersion <= 255 && locator.principalKind === 'account' && locator.principalId === actorId)
      return { kind, key: locator };
    return;
  }
  const records = await byEvent.run(tx, { partition_no: partition, position: locator.position.toString() });
  const record = records[0];
  if (!record || records.length !== 1) return;
  const kind = publicationCommands.find((name) => name === record.kind);
  const token = /^rk1\.(0|[1-9][0-9]{0,2})\.([A-Za-z0-9_-]{43})$/.exec(record.storageKey);
  if (!kind || !token || Number(token[1]) > 255) return;
  const key: Receipt = {
    artifactType: 'command-receipt/v1',
    partitionNo: partition,
    principalKind: 'account',
    principalId: actorId,
    commandKindId: COMMAND_HISTORY_KINDS[kind],
    keyVersion: Number(token[1]),
    keyToken: Buffer.from(token[2]!, 'base64url').toString('hex'),
  };
  if (storageKey(key) === record.storageKey) return { kind, key };
}

async function ready(tx: HistoryTransaction, artifact: HistoryArtifact, barrier: HistoryBarrier, name: Kind | Slot) {
  const { accounts, partition, locator } = artifact;
  const authority = publicationAuthority(accounts, partition);
  if (
    !authority ||
    barrier.version !== 1 ||
    !accounts.some((ref) => ref.accountId === barrier.accountId && ref.accountRoute === barrier.accountRoute)
  )
    return missing;
  const { actor, principal } = authority;
  const command = await commandFor(tx, artifact, actor.accountId);
  if (!command) return missing;
  const { kind, key } = command;
  const creation = kind === 'library.collection.publication.begin';
  const companion = creation ? requested : listing;
  if (
    locator.artifactType === 'command-receipt/v1'
      ? name !== kind
      : locator.artifactType !== 'outbox-event/v1' || name !== [updated, companion][locator.eventSeq]
  )
    return missing;
  const source = await origin.run(tx, {
    partition_no: partition,
    actor_id: actor.accountId,
    actor_route: actor.accountRoute,
    principal_id: principal.accountId,
    command_kind: kind,
    kind_id: key.commandKindId,
    storage_key: storageKey(key),
    owner_count: accounts.length,
    barrier_route: barrier.accountRoute,
    barrier_id: barrier.accountId,
    barrier_at: barrier.at,
    companion_type: companion,
  });
  if (!source || (locator.artifactType === 'outbox-event/v1' && source.position !== locator.position.toString()))
    return missing;
  const collectionId = source.resultCollection ?? source.firstCollection ?? source.secondCollection;
  const publicationId = source.resultPublication ?? source.eventPublication;
  if (
    [source.resultCollection, source.firstCollection, source.secondCollection].some(
      (id) => id !== null && (id !== collectionId || routeOf(id) !== actor.accountRoute),
    ) ||
    [source.resultPublication, source.eventPublication].some(
      (id) => id !== null && (id !== publicationId || routeOf(id) !== actor.accountRoute),
    )
  )
    return missing;
  const event = (eventSeq: number) =>
    Buffer.from(
      encodeLocator({
        artifactType: 'outbox-event/v1',
        partitionNo: partition,
        position: BigInt(source.position),
        eventSeq,
      }),
    );
  const inverse = await roles.run(tx, {
    partition_no: partition,
    epoch: source.epoch,
    receipt: Buffer.from(encodeLocator(key)),
    updated: event(0),
    companion: event(1),
  });
  for (const [slot, state] of [source.receipt, source.updated, source.companion].entries()) {
    const rows = inverse.filter((r) => r.slot === slot);
    if (
      rows.length !== accounts.length ||
      !accounts.every((a) =>
        rows.some(
          (r) =>
            r.version === 1 && r.accountId === a.accountId && r.accountRoute === a.accountRoute && r.roles === a.roles,
        ),
      ) ||
      (state === 'minimized' ? !rows.some((r) => r.received) : rows.some((r) => r.state !== 'pending'))
    )
      return missing;
  }
  if (locator.artifactType === 'outbox-event/v1') {
    const type = locator.eventSeq === 0 ? updated : companion;
    const expected = consumers[type];
    const receipts = await delivery.run(tx, {
      partition_no: partition,
      position: source.position,
      event_seq: locator.eventSeq,
      epoch: source.epoch,
      discovery: type !== requested,
    });
    const envelope = { partition, position: locator.position, epoch: source.epoch };
    if (
      receipts.length !== expected.length ||
      !expected.every((consumer) =>
        receipts.some(
          (r) =>
            r.consumer === consumer &&
            r.state === 'completed' &&
            r.coordinateOnly &&
            r.workflowId === effectWorkflowId(envelope, locator.eventSeq, consumer),
        ),
      )
    )
      return { ready: false, gap: 'library-publication-delivery-pending' } as const;
  } else if (kind !== 'library.collection.publish-selected' && source.receipt === 'present') {
    // Begin and activation belong to the same whole-query work. Selected
    // publication is synchronous and has no downstream response consumer.
    if (!collectionId || !publicationId) return missing;
    const request = {
      owner: 'library',
      intent: {
        queue: 'workflows',
        workflowName: COLLECTION_PUBLICATION_WORKFLOW,
        workflowId: publicationId,
        input: {
          accounts: [actor.accountId],
          route: actor.accountRoute,
          ownerAccountId: actor.accountId,
          collectionId,
          publicationId,
        },
      },
      scope: unionHistoryScope('durable-work/v1', [{ ...actor, roles: bits['durable-initiator'] }], accounts),
    };
    if (
      !(await release.run(tx, {
        partition_no: partition,
        route: actor.accountRoute,
        actor_id: actor.accountId,
        publication_id: publicationId,
        digest: createHash('sha256').update(canonicalize(request)!).digest(),
        creation,
        transaction_id: source.transactionId,
      }))
    )
      return { ready: false, gap: 'library-publication-work-pending' } as const;
  }
  return { ready: true } as const;
}

export function registerCollectionPublicationConsumers(history: HistoryRegistry) {
  for (const name of [...publicationCommands, updated, requested, listing] as const) {
    history.registerOwner({
      name,
      version: 1,
      artifactType: Object.hasOwn(consumers, name) ? 'outbox-event/v1' : 'command-receipt/v1',
      selectedReceiver: 'account-copy/v1',
      readiness: (tx, artifact, barrier) => ready(tx, artifact, barrier, name),
    });
  }
}

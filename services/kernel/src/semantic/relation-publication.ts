import type { Pool, PoolClient } from 'pg';
import type { Static } from 'typebox';
import { currentCommand, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LINKS_CHANGED, RELATION_PUBLICATION_PROGRESS, SEMANTIC_EVENTS } from './events.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { withReadTransaction } from './read.ts';
import { redirectOf } from './subject-redirect.ts';
import {
  armRelationReceiver,
  RelationReceiverStaleError,
  settleRelationReceiver,
  type ReceiverRange,
} from './relation-receiver-coverage.ts';
import ackDelivery from './ack-relation-publication-delivery.sql';
import advancePublication from './advance-relation-publication.sql';
import checkpointPublication from './checkpoint-relation-publication.sql';
import planRepair from './plan-relation-publication-repair.sql';
import planPublication from './plan-relation-publication.sql';
import readDelivery from './read-relation-publication-delivery.sql';
import readNextPublication from './read-next-relation-publication.sql';
import recordPublication from './record-relation-publication.sql';
import readPublication from './read-relation-publication.sql';

export type RelationRepairMarker = Readonly<{ publication_id: string; slot_id: string }>;
type PublicationOrigin = Pick<Envelope, 'partition' | 'epoch' | 'position'>;
export type RelationPublicationAttempt = Readonly<PublicationOrigin & { id: string; generation: number }>;
type PublicationTransition = 'armed' | 'projected' | 'settling' | 'retiring' | 'abandoned' | 'complete';
type RelationSourceEvent = Static<(typeof SEMANTIC_EVENTS)[typeof LINKS_CHANGED]>;
export type RelationPublicationSource = NonNullable<ReturnType<typeof relationPublicationSource>>;
export type RelationRepairPage = {
  through: string;
  /** One mode per ordered dirty key. A means absent, P positive and S suppressed. */
  contexts: { context: string; membership: string }[];
};
export type RepairProjectedRelation = {
  plan(source: RelationPublicationSource, afterContext: string | null): Promise<RelationRepairPage | null | undefined>;
  apply(
    envelope: Envelope,
    source: RelationPublicationSource,
    attempt: RelationPublicationAttempt,
    page: RelationRepairPage,
  ): Promise<boolean>;
};

export function isRelationPublicationEvent(event: Envelope['events'][number]): boolean {
  return event.type === LINKS_CHANGED && (event.data as RelationSourceEvent).context_repair !== undefined;
}

export function mayHaveMinimizedRelationPublication(envelope: Envelope): boolean {
  return envelope.events.some(({ type }) => type === 'com.rezics.history.minimized.v1');
}

function originInput(origin: PublicationOrigin) {
  return { partition: origin.partition, epoch: origin.epoch, position: origin.position.toString() };
}

function attemptInput(attempt: RelationPublicationAttempt) {
  return { ...originInput(attempt), publication_id: attempt.id, generation: attempt.generation };
}

function requirePublicationHome(tx: CommandTransaction, origin: PublicationOrigin) {
  if (currentCommand(tx).partition !== origin.partition)
    throw new TypeError('Relation publication requires its source home');
}

/** Retain the authoring envelope as the source of the ordered dirty keys. */
export async function recordRelationPublication(
  tx: CommandTransaction,
  slot: string,
  dirtyKeys: number,
): Promise<RelationRepairMarker> {
  const { partition, transactionId } = currentCommand(tx);
  const rows = await recordPublication.run(tx, {
    partition,
    publication_id: transactionId,
    dirty_keys: dirtyKeys,
  });
  if (rows.length !== 1) throw new Error('The active relation publication home could not record its origin');
  return { publication_id: transactionId, slot_id: slot };
}

/** Reopen the exact original envelope's continuation from its owning partition. */
export function readRelationPublication(client: Pick<PoolClient, 'query'>, origin: PublicationOrigin) {
  return readPublication.run(client, originInput(origin));
}

/** Keep the earliest unfinished origin visible even when its outbox payload has been minimized. */
export function readNextRelationPublication(client: Pick<PoolClient, 'query'>, partition: number) {
  return readNextPublication.run(client, { partition });
}

/** A minimized event can hide the marker. Locate pending work before accepting that prefix. */
export async function relationPublicationIndex(pool: Pool, envelopes: readonly Envelope[]): Promise<number> {
  const marker = envelopes.findIndex((envelope) => envelope.events.some(isRelationPublicationEvent));
  const through = marker === -1 ? envelopes.length : marker;
  if (!envelopes.slice(0, through).some(mayHaveMinimizedRelationPublication)) return marker;
  const pending = await readNextRelationPublication(pool, envelopes[0]!.partition);
  if (!pending) return marker;
  const position = BigInt(pending.origin_position);
  const hidden = envelopes.findIndex((envelope) => envelope.position >= position);
  return hidden !== -1 && hidden < through ? hidden : marker;
}

/** The retained envelope owns the dirty keys. A partly minimized envelope cannot prove coverage. */
export function relationPublicationSource(
  envelope: Envelope,
  publication: Readonly<{
    partition_no: number;
    origin_epoch: number;
    origin_position: string;
    publication_id: string;
    dirty_keys: number;
  }>,
) {
  if (
    publication.partition_no !== envelope.partition ||
    publication.origin_epoch !== envelope.epoch ||
    publication.origin_position !== envelope.position.toString()
  )
    return null;
  let root: RelationSourceEvent | undefined;
  const changes: RelationSourceEvent['changes'] = [];
  for (const event of envelope.events) {
    if (event.type !== LINKS_CHANGED) continue;
    const data = event.data as RelationSourceEvent;
    const origin = data.context_repair;
    if (!origin) continue;
    const route = routeOf(data.subject);
    if (
      origin.publication_id !== publication.publication_id ||
      route === null ||
      partitionOf(route) !== envelope.partition ||
      routeOf(origin.slot_id) !== route ||
      (root &&
        (root.subject !== data.subject ||
          root.revision !== data.revision ||
          root.security_revision !== data.security_revision ||
          root.context_repair?.slot_id !== origin.slot_id))
    )
      return null;
    root ??= data;
    for (const change of data.changes) {
      if (change.context_id && change.context_id !== GLOBAL_SUBJECT_CONTEXT) continue;
      if (!change.relation || change.slot_id !== origin.slot_id) return null;
      changes.push(change);
    }
  }
  if (!root?.context_repair || changes.length !== publication.dirty_keys) return null;
  return {
    subject: root.subject,
    slot: root.context_repair.slot_id,
    revision: root.revision,
    securityRevision: root.security_revision,
    changes,
  };
}

/** Resolve each receiving target on the same logical-home snapshot as its caller. */
export async function relationPublicationTargets(client: PoolClient, source: RelationPublicationSource) {
  const terminals = new Map<string, string>();
  for (const { target } of source.changes) {
    if (!target || terminals.has(target)) continue;
    let terminal = target;
    const visited = new Set<string>();
    for (;;) {
      const known = terminals.get(terminal);
      if (known) {
        terminal = known;
        break;
      }
      const route = routeOf(terminal);
      if (route === null || visited.has(terminal)) throw new Error('Invalid relation publication target');
      visited.add(terminal);
      const home = await partitionReadClient(client, partitionOf(route));
      const redirect = await redirectOf(home, terminal);
      if (!redirect) break;
      terminal = redirect;
    }
    for (const member of visited) terminals.set(member, terminal);
  }
  return terminals;
}

/** Resolve origin ranges on a read snapshot, then reserve them before any receiving command. */
export async function prepareRelationPublication(pool: Pool, envelope: Envelope) {
  const prepared = await withReadTransaction(pool, async (client) => {
    await partitionReadClient(client, envelope.partition);
    const work = await readRelationPublication(client, envelope);
    if (!work) return null;
    const attempt = {
      partition: envelope.partition,
      epoch: envelope.epoch,
      position: envelope.position,
      id: work.publication_id,
      generation: work.generation,
    };
    if (work.phase !== 'queued') return { attempt, ranges: [] };
    const source = relationPublicationSource(envelope, work);
    if (!source) throw new Error('The retained relation publication input is unavailable');
    const terminals = await relationPublicationTargets(client, source);
    const ranges: ReceiverRange[] = [];
    for (const edge of source.changes) {
      if (edge.project_outbound)
        ranges.push({
          route: routeOf(source.subject)!,
          subject: source.subject,
          inbound: false,
          property: edge.property,
        });
      if (!edge.target) continue;
      const terminal = terminals.get(edge.target)!;
      ranges.push({ route: routeOf(terminal)!, subject: terminal, inbound: true, property: edge.property });
    }
    return { attempt, ranges };
  });
  if (!prepared) return null;
  const { attempt, ranges } = prepared;
  if (ranges.length) {
    await runCommand(pool, { partition: attempt.partition }, async (tx) => {
      if (!(await planRelationPublication(tx, attempt, ranges))) return noEffect(false);
      return { value: true, events: [publicationProgress(attempt)] };
    });
  }
  return attempt;
}

/** Resume one durable stage while the link checkpoint remains before this origin. */
export async function stepRelationPublication(
  pool: Pool,
  envelope: Envelope,
  project: (source: RelationPublicationSource, attempt: RelationPublicationAttempt) => Promise<boolean>,
  repair: RepairProjectedRelation,
): Promise<boolean> {
  const work = await readRelationPublication(pool, envelope);
  if (!work) return false;
  if (work.phase === 'complete') return true;
  const attempt = {
    partition: envelope.partition,
    epoch: envelope.epoch,
    position: envelope.position,
    id: work.publication_id,
    generation: work.generation,
  };
  const commit = async (write: (tx: CommandTransaction) => Promise<boolean>) =>
    (
      await runCommand(pool, { partition: attempt.partition }, async (tx) => {
        if (!(await write(tx))) return noEffect(false);
        return { value: true, events: [publicationProgress(attempt)] };
      })
    ).value;
  const transition = (action: PublicationTransition) => commit((tx) => advanceRelationPublication(tx, attempt, action));
  // Finishing native deliveries only needs the exact receiving plan, even if History removed the original payload.
  if (work.phase === 'retiring' || work.phase === 'settling') {
    if ((await deliverRelationPublicationPage(pool, attempt, 'settle')) !== 'idle') return false;
    if (work.phase === 'settling') return transition('complete');
    await transition('abandoned');
    return false;
  }
  const source = relationPublicationSource(envelope, work);
  if (!source) return false;
  try {
    switch (work.phase) {
      case 'queued':
        await prepareRelationPublication(pool, envelope);
        break;
      case 'arming':
        if ((await deliverRelationPublicationPage(pool, attempt, 'arm')) === 'idle') await transition('armed');
        break;
      case 'armed':
        if (await project(source, attempt)) await transition('projected');
        break;
      case 'projected': {
        if (work.repair_exhausted) {
          await transition('settling');
          break;
        }
        if (!work.repair_page) {
          const page = await repair.plan(source, work.after_context);
          if (page !== undefined)
            await commit((tx) => planRelationRepairPage(tx, attempt, work.after_context, page, source.changes.length));
          break;
        }
        const page = work.repair_page as RelationRepairPage;
        if (await repair.apply(envelope, source, attempt, page))
          await commit((tx) => checkpointRelationPublication(tx, attempt, work.after_context, page.through));
        break;
      }
    }
  } catch (error) {
    if (!(error instanceof RelationReceiverStaleError)) throw error;
    const latest = await readRelationPublication(pool, envelope);
    // A concurrent projector may already have moved the source. A lost hold on
    // the same attempt needs recovery before this origin can advance.
    if (latest?.generation === work.generation && latest.phase === work.phase) throw error;
  }
  return false;
}

/** Freeze the chosen memberships before dispatch. A null plan proves the registry is exhausted. */
export async function planRelationRepairPage(
  tx: CommandTransaction,
  attempt: RelationPublicationAttempt,
  previous: string | null,
  page: RelationRepairPage | null,
  dirtyKeys: number,
): Promise<boolean> {
  requirePublicationHome(tx, attempt);
  if (page) {
    let last = previous ?? '';
    if (page.contexts.length > 64) throw new RangeError('Relation repair pages accept at most 64 Contexts');
    for (const { context, membership } of page.contexts) {
      if (context <= last || context > page.through || membership.length !== dirtyKeys || !/^[APS]+$/.test(membership))
        throw new TypeError('Invalid relation repair page');
      last = context;
    }
  }
  return (await planRepair.run(tx, { ...attemptInput(attempt), previous, page })).length > 0;
}

async function planRelationPublication(
  tx: CommandTransaction,
  attempt: RelationPublicationAttempt,
  ranges: readonly ReceiverRange[],
): Promise<boolean> {
  requirePublicationHome(tx, attempt);
  const homes = new Map<number, Map<string, ReceiverRange>>();
  for (const range of ranges) {
    if (routeOf(range.subject) !== range.route || !range.property)
      throw new TypeError('Relation publication delivery requires an exact receiving range');
    const partition = partitionOf(range.route);
    const home = homes.get(partition) ?? new Map<string, ReceiverRange>();
    home.set(JSON.stringify([range.subject, range.inbound, range.property]), range);
    homes.set(partition, home);
  }
  const deliveries = [];
  for (const [partition, home] of [...homes].sort(([left], [right]) => left - right)) {
    const ordered = [...home.values()];
    for (let offset = 0; offset < ordered.length; offset += 100)
      deliveries.push({ receiver_partition: partition, ranges: ordered.slice(offset, offset + 100) });
  }
  if (!deliveries.length) return false;
  return (await planPublication.run(tx, { ...attemptInput(attempt), deliveries })).length === deliveries.length;
}

/** Compare-and-set the source phase. Pending receiver receipts prevent terminal transitions. */
export async function advanceRelationPublication(
  tx: CommandTransaction,
  attempt: RelationPublicationAttempt,
  action: PublicationTransition,
): Promise<boolean> {
  requirePublicationHome(tx, attempt);
  return (await advancePublication.run(tx, { ...attemptInput(attempt), action })).length > 0;
}

/** Advance only after the worker has committed every dirty key for the acknowledged Context. */
export async function checkpointRelationPublication(
  tx: CommandTransaction,
  attempt: RelationPublicationAttempt,
  previous: string | null,
  after: string,
): Promise<boolean> {
  requirePublicationHome(tx, attempt);
  return (await checkpointPublication.run(tx, { ...attemptInput(attempt), previous, after })).length > 0;
}

/** Commit at most one receiving page and record its actual native command coordinates at the source. */
export async function deliverRelationPublicationPage(
  pool: Pool,
  attempt: RelationPublicationAttempt,
  action: 'arm' | 'settle',
): Promise<'idle' | 'delivered' | 'refused' | 'stale'> {
  const settle = action === 'settle';
  const input = attemptInput(attempt);
  const delivery = await readDelivery.run(pool, { ...input, settle });
  if (!delivery) return 'idle';
  const { page, receiver_partition: receiverPartition } = delivery;
  if (page === null || receiverPartition === null || !Array.isArray(delivery.ranges))
    throw new Error('Invalid relation publication delivery');
  const publication = { id: attempt.id, generation: attempt.generation };
  const progress = publicationProgress(attempt);
  const ranges = delivery.ranges as ReceiverRange[];
  const received = await runCommand(pool, { partition: receiverPartition }, async (tx) => {
    if (settle) {
      if (!(await settleRelationReceiver(tx, publication, ranges))) {
        throw new Error('The receiving scope could not settle this publication generation');
      }
    } else if (!(await armRelationReceiver(tx, publication, ranges))) return noEffect(false);
    return { value: true, events: [progress] };
  });
  const source = await runCommand(pool, { partition: attempt.partition }, async (tx) => {
    if (!received.value) {
      if (!(await advanceRelationPublication(tx, attempt, 'retiring'))) return noEffect('stale' as const);
      return { value: 'refused' as const, events: [progress] };
    }
    const receipt = {
      epoch: received.epoch,
      position: received.position.toString(),
      transaction_id: received.transactionId,
    };
    const ack = await ackDelivery.run(tx, {
      ...input,
      settle,
      page,
      receiver_partition: received.partition,
      receipt,
    });
    return ack.length > 0 ? { value: 'delivered' as const, events: [progress] } : noEffect('stale' as const);
  });
  return source.value;
}

function publicationProgress(attempt: RelationPublicationAttempt) {
  return { type: RELATION_PUBLICATION_PROGRESS, data: { partition: attempt.partition, publication_id: attempt.id } };
}

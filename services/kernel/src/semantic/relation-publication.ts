import type { Pool, PoolClient } from 'pg';
import type { Static } from 'typebox';
import { currentCommand, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LINKS_CHANGED, RELATION_PUBLICATION_PROGRESS, SEMANTIC_EVENTS } from './events.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { recordSemanticSourceCommit } from './erasure-producer.ts';
import { withReadTransaction } from './read.ts';
import { redirectOf } from './subject-redirect.ts';
import {
  armRelationReceiver,
  RelationReceiverStaleError,
  requireCurrentRelationReceiver,
  settleRelationReceiver,
  type ReceiverMemberKey,
  type ReceiverRange,
} from './relation-receiver-coverage.ts';
import ackDelivery from './ack-relation-publication-delivery.sql';
import advancePublication from './advance-relation-publication.sql';
import checkpointPublication from './checkpoint-relation-publication.sql';
import checkpointWithdrawal from './checkpoint-relation-withdrawal.sql';
import lockSources from './lock-relation-publication-sources.sql';
import planRepair from './plan-relation-publication-repair.sql';
import planPublication from './plan-relation-publication.sql';
import readDelivery from './read-relation-publication-delivery.sql';
import readNextPublication from './read-next-relation-publication.sql';
import recordPublication from './record-relation-publication.sql';
import readPublication from './read-relation-publication.sql';
import readRepairCandidates from './read-relation-repair-candidates.sql';
import readWithdrawalContexts from './read-relation-withdrawal-contexts.sql';
import readWithdrawalRedirects from './read-relation-withdrawal-redirects.sql';
import removeWithdrawnMembers from './remove-withdrawn-relation-members.sql';

export type RelationRepairMarker = Readonly<{ publication_id: string; slot_id: string }>;
type PublicationOrigin = Pick<Envelope, 'partition' | 'epoch' | 'position'>;
export type RelationPublicationAttempt = Readonly<PublicationOrigin & { id: string; generation: number }>;
type PublicationTransition = 'armed' | 'projected' | 'settling' | 'retiring' | 'abandoned' | 'complete';
type RelationSourceEvent = Static<(typeof SEMANTIC_EVENTS)[typeof LINKS_CHANGED]>;
export type RelationRepairChange = RelationSourceEvent['changes'][number] & { source_key_revision?: number };
type RelationOrigin = {
  subject: string;
  slot: string;
  revision: number;
  securityRevision: number;
};
type RelationOriginInput = RelationOrigin & {
  changes: (Pick<RelationRepairChange, 'property' | 'statement' | 'target' | 'present'> & {
    project_outbound: boolean;
    filter_value: string;
    outbound_order: NonNullable<RelationRepairChange['outbound_order']> | null;
  })[];
};
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const relationWithdrawalBasis = {
  actorAccountId: '00000000-0000-8000-8000-000000000001',
  clientId: 'internal-semantic-relation-withdrawal',
  requestedBy: null,
};
export type RelationPublicationSource = RelationOrigin & {
  changes: RelationRepairChange[];
  needsPayloads?: true;
};
type RelationPublicationWork = NonNullable<Awaited<ReturnType<typeof readRelationPublication>>>;
type RelationWithdrawal = {
  candidate: string;
  after: string | null;
  page: {
    through: string;
    next: number;
    deliveries: ReceiverMemberKey[][];
  } | null;
};
type WithdrawalReceipt = { partition: number; epoch: number; position: string; transaction_id: string };
export type RelationRepairPage = {
  through: string;
  /** One mode per ordered dirty key. A means absent, P positive and S suppressed. */
  contexts: { context: string; membership: string }[];
};
export type RepairProjectedRelation = {
  authorizeSources(
    client: Pick<PoolClient, 'query'>,
    source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
    candidates: readonly string[],
  ): Promise<boolean>;
  readPayloads(
    source: RelationPublicationSource,
    changes: RelationRepairChange[],
  ): Promise<RelationRepairChange[] | undefined>;
  plan(source: RelationPublicationSource, afterContext: string | null): Promise<RelationRepairPage | null | undefined>;
  apply(
    envelope: Envelope,
    source: RelationPublicationSource,
    attempt: RelationPublicationAttempt,
    page: RelationRepairPage,
    withdrawn: ReadonlySet<string>,
  ): Promise<boolean>;
};

export class RelationPublicationSourceUnavailableError extends Error {
  constructor() {
    super('A relation publication source is no longer available for receiving writes');
  }
}

/** The receiving transaction keeps the original payload live until it commits the copy. */
export async function lockRelationPublicationSources(
  tx: CommandTransaction,
  source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
  candidates: readonly string[],
): Promise<void> {
  const ids = [...new Set(candidates)];
  if (!ids.length) return;
  if (ids.length > 100) throw new RangeError('Relation publication source locking accepts a bounded page');
  const rows = await lockSources.run(tx, {
    route: routeOf(source.subject)!,
    subject_id: source.subject,
    slot_id: source.slot,
    candidates: ids,
  });
  if (rows.length !== ids.length) throw new RelationPublicationSourceUnavailableError();
}

/** Missing proof keeps an origin pending. Only the native minimizer can prove withdrawal. */
export function readRelationPublicationSources(
  client: Pick<PoolClient, 'query'>,
  source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
  candidates: readonly string[],
) {
  if (candidates.length > 100) throw new RangeError('Relation publication source reads accept a bounded page');
  return readRepairCandidates.run(client, {
    route: routeOf(source.subject)!,
    subject_id: source.subject,
    slot_id: source.slot,
    candidates: [...candidates],
  });
}

/** Remove one addressed page of physical copies after the owning Source has irreversibly withdrawn. */
export async function withdrawRelationPublicationMembers(
  pool: Pool,
  attempt: RelationPublicationAttempt,
  source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
  keys: readonly ReceiverMemberKey[],
) {
  if (!keys.length || keys.length > 100) throw new RangeError('Relation withdrawal requires a bounded receiving page');
  const partition = partitionOf(keys[0]!.route);
  for (const key of keys) {
    if (
      routeOf(key.subject) !== key.route ||
      partitionOf(key.route) !== partition ||
      (key.inbound ? key.opposite !== source.subject : key.subject !== source.subject || key.slot !== source.slot)
    )
      throw new TypeError('Relation withdrawal requires exact receiving keys for its Source');
  }
  const candidates = [...new Set(keys.map(({ statement }) => statement))];
  return runCommand(pool, { partition, basis: relationWithdrawalBasis }, async (tx, { transactionId }) => {
    await requireCurrentRelationReceiver(tx, attempt, keys);
    const states = await readRelationPublicationSources(tx, source, candidates);
    if (states.length !== candidates.length || states.some(({ state }) => state !== 'withdrawn')) return noEffect(null);
    await recordSemanticSourceCommit(tx, transactionId);
    const removed = await removeWithdrawnMembers.run(tx, {
      keys: keys.map((key) => ({
        route: key.route,
        subject_id: key.subject,
        context_id: key.context,
        property: key.property,
        inbound: key.inbound,
        opposite_id: key.opposite,
        statement_id: key.statement,
        filter_value: key.filter,
        slot_id: key.inbound ? null : key.slot,
      })),
    });
    return { value: removed.removed, events: [publicationProgress(attempt)] };
  });
}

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

/** Preserve the ordered operation addresses on the actual authoring command. */
export async function recordRelationPublication(
  tx: CommandTransaction,
  source: RelationPublicationSource,
): Promise<RelationRepairMarker> {
  const { partition, transactionId } = currentCommand(tx);
  const { subject, slot, revision, securityRevision, changes } = source;
  const originInput: RelationOriginInput = {
    subject,
    slot,
    revision,
    securityRevision,
    changes: changes.map(
      ({ property, statement, target, present, project_outbound, filter_value, outbound_order }) => ({
        property,
        statement,
        target,
        present,
        project_outbound: project_outbound ?? false,
        filter_value: filter_value ?? NIL_UUID,
        outbound_order: outbound_order ?? null,
      }),
    ),
  };
  const rows = await recordPublication.run(tx, {
    partition,
    publication_id: transactionId,
    dirty_keys: changes.length,
    origin_input: originInput,
  });
  if (rows.length !== 1) throw new Error('The active relation publication home could not record its origin');
  return { publication_id: transactionId, slot_id: slot };
}

/** Reopen the exact original envelope's continuation from its owning partition. */
export async function readRelationPublication(client: Pick<PoolClient, 'query'>, origin: PublicationOrigin) {
  const work = await readPublication.run(client, originInput(origin));
  if (!work) return work;
  const withdrawn = work.withdrawn_candidates.filter((id) => id !== null);
  if (withdrawn.length !== work.withdrawn_candidates.length) throw new Error('Invalid relation withdrawal candidates');
  return { ...work, withdrawn_candidates: withdrawn };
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

/** Use the authoring addresses when any marked payload may have been removed. */
export function relationPublicationSource(
  envelope: Envelope,
  publication: Readonly<{
    partition_no: number;
    origin_epoch: number;
    origin_position: string;
    publication_id: string;
    dirty_keys: number;
    origin_input: unknown;
  }>,
): RelationPublicationSource | null {
  if (
    publication.partition_no !== envelope.partition ||
    publication.origin_epoch !== envelope.epoch ||
    publication.origin_position !== envelope.position.toString()
  )
    return null;
  if (mayHaveMinimizedRelationPublication(envelope)) {
    const origin = publication.origin_input as RelationOriginInput | null;
    if (!origin || origin.changes.length !== publication.dirty_keys) return null;
    const route = routeOf(origin.subject);
    if (route === null || partitionOf(route) !== envelope.partition || routeOf(origin.slot) !== route) return null;
    return {
      ...origin,
      needsPayloads: true,
      changes: origin.changes.map((change) => ({ ...change, relation: true, slot_id: origin.slot })),
    };
  }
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

export function relationPublicationMemberKeys(
  source: RelationPublicationSource,
  change: RelationPublicationSource['changes'][number],
  terminal?: string,
): ReceiverMemberKey[] {
  const common = {
    context: change.context_id ?? GLOBAL_SUBJECT_CONTEXT,
    property: change.property,
    statement: change.statement,
    filter: change.filter_value ?? NIL_UUID,
  };
  const keys: ReceiverMemberKey[] = [];
  if (change.project_outbound)
    keys.push({
      ...common,
      route: routeOf(source.subject)!,
      subject: source.subject,
      inbound: false,
      slot: source.slot,
      opposite: change.target ?? NIL_UUID,
    });
  if (terminal)
    keys.push({
      ...common,
      route: routeOf(terminal)!,
      subject: terminal,
      inbound: true,
      opposite: source.subject,
    });
  return keys;
}

async function findWithdrawnCandidate(pool: Pool, source: RelationPublicationSource, withdrawn: ReadonlySet<string>) {
  const candidates = [...new Set(source.changes.map(({ statement }) => statement))].filter((id) => !withdrawn.has(id));
  for (let offset = 0; offset < candidates.length; offset += 100) {
    const states = await readRelationPublicationSources(pool, source, candidates.slice(offset, offset + 100));
    const terminal = states.find(({ state }) => state === 'withdrawn');
    if (terminal) return terminal.candidate_id;
  }
}

/** Freeze a page of exact native addresses, then acknowledge each home before moving its cursor. */
async function stepRelationWithdrawal(
  pool: Pool,
  source: RelationPublicationSource,
  attempt: RelationPublicationAttempt,
  work: RelationPublicationWork,
  withdrawal: RelationWithdrawal,
) {
  const expected = work.withdrawal as RelationWithdrawal | null;
  async function save(next: RelationWithdrawal | null, completed: string | null, receipt: WithdrawalReceipt | null) {
    await runCommand(pool, { partition: attempt.partition }, async (tx) => {
      const rows = await checkpointWithdrawal.run(tx, {
        ...attemptInput(attempt),
        phase: work.phase,
        withdrawn: work.withdrawn_candidates,
        expected,
        next,
        completed,
        receipt,
      });
      if (!rows.length) return noEffect(false);
      return { value: true, events: [publicationProgress(attempt)] };
    });
  }
  if (!expected) {
    await save(withdrawal, null, null);
    return;
  }
  const { after, candidate, page } = withdrawal;
  if (page) {
    const received = await withdrawRelationPublicationMembers(pool, attempt, source, page.deliveries[page.next]!);
    if (received.value !== 0) return;
    const next = page.next + 1;
    await save(
      next === page.deliveries.length
        ? { candidate, after: page.through, page: null }
        : { ...withdrawal, page: { ...page, next } },
      null,
      {
        partition: received.partition,
        epoch: received.epoch,
        position: received.position.toString(),
        transaction_id: received.transactionId,
      },
    );
    return;
  }
  const addresses = source.changes
    .filter(({ statement }) => statement === candidate)
    .flatMap((change) => relationPublicationMemberKeys(source, change, change.target ?? undefined));
  if (!addresses.length) throw new Error('Relation withdrawal has no receiving addresses');
  const contexts = await withReadTransaction(pool, async (client) => {
    const route = routeOf(source.subject)!;
    await partitionReadClient(client, partitionOf(route));
    if (after === null) {
      const receivers = [...new Set([source.subject, ...addresses.map(({ subject }) => subject)])];
      for (let offset = 0; offset < receivers.length; offset += 100) {
        const history = await readWithdrawalRedirects.run(client, { targets: receivers.slice(offset, offset + 100) });
        // A moved copy can still exist at an earlier terminal, outside the current receiving plan.
        if (history.has_history) return;
      }
      return [GLOBAL_SUBJECT_CONTEXT];
    }
    const rows = await readWithdrawalContexts.run(client, {
      route,
      subject_id: source.subject,
      slot_id: source.slot,
      after,
      page_size: Math.max(1, Math.floor(64 / addresses.length)),
    });
    return rows.map(({ context_id }) => context_id!);
  });
  if (!contexts) return;
  if (!contexts.length) {
    await save(null, candidate, null);
    return;
  }
  const homes = new Map<number, ReceiverMemberKey[]>();
  for (const address of addresses) {
    const partition = partitionOf(address.route);
    const keys = homes.get(partition) ?? [];
    for (const context of contexts) keys.push({ ...address, context });
    homes.set(partition, keys);
  }
  const deliveries: ReceiverMemberKey[][] = [];
  for (const [, keys] of [...homes].sort(([left], [right]) => left - right)) {
    for (let offset = 0; offset < keys.length; offset += 100) deliveries.push(keys.slice(offset, offset + 100));
  }
  const through = after === null ? NIL_UUID : contexts.at(-1)!;
  await save({ ...withdrawal, page: { through, next: 0, deliveries } }, null, null);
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
  project: (
    source: RelationPublicationSource,
    attempt: RelationPublicationAttempt,
    withdrawn: ReadonlySet<string>,
  ) => Promise<boolean>,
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
    const withdrawn = new Set(work.withdrawn_candidates);
    if (work.phase === 'armed' || work.phase === 'projected') {
      const pending = work.withdrawal as RelationWithdrawal | null;
      const candidate = pending ? null : await findWithdrawnCandidate(pool, source, withdrawn);
      const withdrawal = pending ?? (candidate ? { candidate, after: null, page: null } : null);
      if (withdrawal) {
        await stepRelationWithdrawal(pool, source, attempt, work, withdrawal);
        return false;
      }
    }
    switch (work.phase) {
      case 'queued':
        await prepareRelationPublication(pool, envelope);
        break;
      case 'arming':
        if ((await deliverRelationPublicationPage(pool, attempt, 'arm')) === 'idle') await transition('armed');
        break;
      case 'armed':
        if (await project(source, attempt, withdrawn)) await transition('projected');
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
        if (await repair.apply(envelope, source, attempt, page, withdrawn))
          await commit((tx) => checkpointRelationPublication(tx, attempt, work.after_context, page.through));
        break;
      }
    }
  } catch (error) {
    if (error instanceof RelationPublicationSourceUnavailableError) return false;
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

import type { Pool, PoolClient } from 'pg';
import type { Static } from 'typebox';
import { currentCommand, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LINKS_CHANGED, RELATION_PUBLICATION_PROGRESS, SEMANTIC_EVENTS } from './events.ts';
import { mayHaveMinimizedRelationPublication } from './link-projection-inputs.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { recordSemanticSourceCommit } from './erasure-producer.ts';
import { withReadTransaction } from './read.ts';
import { redirectOf } from './subject-redirect.ts';
import {
  armRelationReceiver,
  RelationReceiverStaleError,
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
import pruneSparseScan from './links-prune-sparse-scan.sql';
import readDelivery from './read-relation-publication-delivery.sql';
import readNextPublication from './read-next-relation-publication.sql';
import recordPublication from './record-relation-publication.sql';
import readPublication from './read-relation-publication.sql';
import readRepairCandidates from './read-relation-repair-candidates.sql';
import readWithdrawalMembers from './read-relation-withdrawal-members.sql';
import removeWithdrawnMembers from './remove-withdrawn-relation-members.sql';

export type RelationRepairMarker = Readonly<{ publication_id: string; slot_id: string }>;
type PublicationOrigin = Pick<Envelope, 'partition' | 'epoch' | 'position'>;
export type RelationPublicationAttempt = Readonly<
  PublicationOrigin & {
    id: string;
    generation: number;
    authorizeSparseDispatch?: (tx: CommandTransaction) => Promise<boolean>;
  }
>;
type PublicationTransition = 'armed' | 'projected' | 'settling' | 'retiring' | 'abandoned' | 'complete';
type RelationPublicationStep = 'advanced' | 'waiting' | 'withheld' | 'complete';
export type SparseRelationDispatch = {
  authorize: NonNullable<RelationPublicationAttempt['authorizeSparseDispatch']>;
  complete: (tx: CommandTransaction) => Promise<void>;
};
export type RelationSourceEvent = Static<(typeof SEMANTIC_EVENTS)[typeof LINKS_CHANGED]>;
export type RelationRepairChange = RelationSourceEvent['changes'][number] & { source_key_revision?: number };
type RelationOrigin = {
  subject: string;
  slot: string;
  revision: number;
  securityRevision: number;
  /** Local visibility changes leave the Global base untouched. */
  localCredit?: { through: string; action: 'withdraw' | 'restore' };
  /** A null registration end means that only the Global cut is needed. */
  globalVisibility?: { through: string | null; action: 'withdraw' | 'restore' };
};
type RelationOriginInput = RelationOrigin & {
  changes: (Pick<RelationRepairChange, 'property' | 'statement' | 'target' | 'present'> & {
    project_outbound: boolean;
    character_target?: string;
    filter_value: string;
    outbound_order: NonNullable<RelationRepairChange['outbound_order']> | null;
  })[];
};
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const relationWithdrawalIdentity = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-semantic-relation-withdrawal', requestedBy: null },
} as const;
export type RelationPublicationSource = RelationOrigin & {
  changes: RelationRepairChange[];
  needsPayloads?: true;
};
type RelationPublicationWork = NonNullable<Awaited<ReturnType<typeof readRelationPublication>>>;
type PhysicalRelationKey = { key: string; route: number };
type RelationWithdrawal = {
  candidate: string;
  inbound: boolean;
  after: PhysicalRelationKey | null;
  page: {
    through: PhysicalRelationKey;
    next: number;
    deliveries: PhysicalRelationKey[][];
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
  absence?: string,
): Promise<void> {
  const ids = [...new Set(candidates)];
  if (!ids.length) return;
  if (ids.length > 100) throw new RangeError('Relation publication source locking accepts a bounded page');
  const rows = await lockSources.run(tx, {
    route: routeOf(source.subject)!,
    subject_id: source.subject,
    slot_id: source.slot,
    candidates: ids,
    absence: absence ?? null,
  });
  if (rows.length !== ids.length) throw new RelationPublicationSourceUnavailableError();
}

/** Missing proof keeps an origin pending. Only the native minimizer can prove withdrawal. */
export function readRelationPublicationSources(
  client: Pick<PoolClient, 'query'>,
  source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
  candidates: readonly string[],
  pending?: { revision: number; restoreSecurity: number | null },
) {
  if (candidates.length > 100) throw new RangeError('Relation publication source reads accept a bounded page');
  return readRepairCandidates.run(client, {
    route: routeOf(source.subject)!,
    subject_id: source.subject,
    slot_id: source.slot,
    candidates: [...candidates],
    source_revision: pending?.revision ?? null,
    restore_security: pending?.restoreSecurity == null ? null : String(pending.restoreSecurity),
  });
}

/** Remove a physical page at its receiving home, including receivers that now redirect. */
async function withdrawRelationPublicationMembers(
  pool: Pool,
  attempt: RelationPublicationAttempt,
  source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
  candidate: string,
  inbound: boolean,
  keys: readonly PhysicalRelationKey[],
) {
  if (!keys.length || keys.length > 64) throw new RangeError('Relation withdrawal requires a bounded receiving page');
  const partition = partitionOf(keys[0]!.route);
  if (keys.some(({ route }) => partitionOf(route) !== partition))
    throw new TypeError('Relation withdrawal requires one receiving home');
  return runCommand(pool, { partition, ...relationWithdrawalIdentity }, async (tx, { transactionId }) => {
    const states = await readRelationPublicationSources(tx, source, [candidate]);
    if (states[0]?.state !== 'withdrawn') return noEffect(false);
    await recordSemanticSourceCommit(tx, transactionId);
    await removeWithdrawnMembers.run(tx, {
      source_subject: source.subject,
      candidate,
      inbound,
      keys: keys.map(({ route, key }) => ({ route, erasure_key: key })),
    });
    return { value: true, events: [publicationProgress(attempt)] };
  });
}

export function isRelationPublicationEvent(event: Envelope['events'][number]): boolean {
  return event.type === LINKS_CHANGED && (event.data as RelationSourceEvent).context_repair !== undefined;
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

/** Preserve the ordered operation addresses when the slot has registered Contexts. */
export async function recordRelationPublication(
  tx: CommandTransaction,
  source: RelationPublicationSource,
): Promise<RelationRepairMarker | undefined> {
  const { partition, transactionId } = currentCommand(tx);
  const { subject, slot, revision, securityRevision, changes } = source;
  const originInput: RelationOriginInput = {
    subject,
    slot,
    revision,
    securityRevision,
    ...(source.localCredit && { localCredit: source.localCredit }),
    ...(source.globalVisibility && { globalVisibility: source.globalVisibility }),
    changes: changes.map(
      ({ property, statement, target, present, project_outbound, character_target, filter_value, outbound_order }) => ({
        property,
        statement,
        target,
        present,
        project_outbound: project_outbound ?? false,
        ...(character_target !== undefined && { character_target }),
        filter_value: filter_value ?? NIL_UUID,
        outbound_order: outbound_order ?? null,
      }),
    ),
  };
  const recorded = await recordPublication.run(tx, {
    partition,
    route: routeOf(subject)!,
    subject,
    slot,
    publication_id: transactionId,
    dirty_keys: changes.length,
    global_visibility: !!source.globalVisibility,
    origin_input: originInput,
  });
  if (recorded !== null) return { publication_id: transactionId, slot_id: slot };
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
  const retained = publication.origin_input as RelationOriginInput | null;
  // Candidate visibility markers never contain copy payloads. Validate their
  // one-candidate scope before planning either mirror, even after minimization.
  const visibility = retained?.localCredit ?? retained?.globalVisibility;
  const present = retained?.globalVisibility?.action === 'restore';
  if (
    retained &&
    visibility &&
    ((retained.localCredit && retained.globalVisibility) ||
      (visibility.through === null ? !retained.globalVisibility : routeOf(visibility.through) === null) ||
      !['withdraw', 'restore'].includes(visibility.action) ||
      retained.changes.length !== publication.dirty_keys ||
      retained.changes.some(
        (change) => change.present !== present || change.statement !== retained.changes[0]!.statement,
      ))
  )
    return null;
  if (mayHaveMinimizedRelationPublication(envelope)) {
    if (!retained || retained.changes.length !== publication.dirty_keys) return null;
    const route = routeOf(retained.subject);
    if (route === null || partitionOf(route) !== envelope.partition || routeOf(retained.slot) !== route) return null;
    return {
      ...retained,
      ...(visibility?.action !== 'withdraw' && { needsPayloads: true as const }),
      changes: retained.changes.map((change) => ({ ...change, relation: true, slot_id: retained.slot })),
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
  if (
    visibility &&
    retained &&
    (root.subject !== retained.subject ||
      root.context_repair.slot_id !== retained.slot ||
      root.revision !== retained.revision ||
      root.security_revision !== retained.securityRevision ||
      changes.some(
        (change, i) =>
          change.present !== present ||
          change.statement !== retained.changes[i]!.statement ||
          change.property !== retained.changes[i]!.property ||
          change.target !== retained.changes[i]!.target ||
          change.project_outbound !== retained.changes[i]!.project_outbound ||
          change.character_target !== retained.changes[i]!.character_target ||
          change.outbound_order !== retained.changes[i]!.outbound_order ||
          (change.filter_value ?? NIL_UUID) !== retained.changes[i]!.filter_value,
      ))
  )
    return null;
  return {
    ...(retained?.localCredit && { localCredit: retained.localCredit }),
    ...(retained?.globalVisibility && { globalVisibility: retained.globalVisibility }),
    ...(visibility?.action === 'restore' && { needsPayloads: true as const }),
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

async function readPublicationCandidateState(pool: Pool, source: RelationPublicationSource, withdrawn: Set<string>) {
  const candidates = [...new Set(source.changes.map(({ statement }) => statement))].filter((id) => !withdrawn.has(id));
  const visibility = source.localCredit ?? source.globalVisibility;
  let withheld = false;
  for (let offset = 0; offset < candidates.length; offset += 100) {
    const states = await readRelationPublicationSources(pool, source, candidates.slice(offset, offset + 100), {
      revision: source.revision,
      restoreSecurity: visibility?.action === 'restore' ? source.securityRevision : null,
    });
    // Skip superseded copies only on this step. A later proven absence owns
    // removal. Never record supersession as physical minimization.
    for (const state of states) if (state.superseded) withdrawn.add(state.candidate_id!);
    const terminal = states.find(({ state }) => state === 'withdrawn');
    if (terminal) return { candidate: terminal.candidate_id, withheld };
    if (visibility && (states.length !== 1 || !states[0]!.retained)) return;
    withheld ||= states.some(({ state, superseded }) => state === 'withheld' && !superseded);
  }
  return { withheld };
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
    const result = await runCommand(pool, { maintenance: true, partition: attempt.partition }, async (tx) => {
      const saved = await checkpointWithdrawal.run(tx, {
        ...attemptInput(attempt),
        phase: work.phase,
        withdrawn: work.withdrawn_candidates,
        expected,
        next,
        completed,
        receipt,
      });
      if (!saved) return noEffect(false);
      return { value: true, events: [publicationProgress(attempt)] };
    });
    return result.value;
  }
  if (!expected) return save(withdrawal, null, null);
  const { after, candidate, inbound, page } = withdrawal;
  if (page) {
    const received = await withdrawRelationPublicationMembers(
      pool,
      attempt,
      source,
      candidate,
      inbound,
      page.deliveries[page.next]!,
    );
    if (!received.value) return false;
    const next = page.next + 1;
    return save(
      next === page.deliveries.length
        ? { ...withdrawal, after: page.through, page: null }
        : { ...withdrawal, page: { ...page, next } },
      null,
      {
        partition: received.partition,
        epoch: received.epoch,
        position: received.position.toString(),
        transaction_id: received.transactionId,
      },
    );
  }
  const members = await withReadTransaction(pool, async (client) => {
    const states = await readRelationPublicationSources(client, source, [candidate]);
    if (states[0]?.state !== 'withdrawn') return;
    const rows = await readWithdrawalMembers.run(client, {
      source_route: routeOf(source.subject)!,
      source_subject: source.subject,
      candidate,
      inbound,
      after_key: after?.key ?? '0',
      after_route: after?.route ?? 0,
    });
    return rows.map(({ erasure_key, route }) => ({ key: erasure_key!, route: route! }));
  });
  if (!members) return false;
  if (!members.length)
    return inbound ? save(null, candidate, null) : save({ ...withdrawal, inbound: true, after: null }, null, null);
  const homes = new Map<number, PhysicalRelationKey[]>();
  for (const member of members) {
    const partition = partitionOf(member.route);
    const keys = homes.get(partition) ?? [];
    keys.push(member);
    homes.set(partition, keys);
  }
  const deliveries = [...homes].sort(([left], [right]) => left - right).map(([, keys]) => keys);
  return save({ ...withdrawal, page: { through: members.at(-1)!, next: 0, deliveries } }, null, null);
}

/** Resolve origin ranges on a read snapshot, then reserve them before any receiving command. */
export async function prepareRelationPublication(pool: Pool, envelope: Envelope, directTargets = false) {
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
    if (directTargets && [...terminals].some(([original, terminal]) => original !== terminal)) return null;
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
    await runCommand(pool, { maintenance: true, partition: attempt.partition }, async (tx) => {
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
  sparseDispatch?: SparseRelationDispatch,
): Promise<RelationPublicationStep> {
  const work = await readRelationPublication(pool, envelope);
  if (!work) return 'waiting';
  if (work.phase === 'complete') return 'complete';
  const attempt = {
    partition: envelope.partition,
    epoch: envelope.epoch,
    position: envelope.position,
    id: work.publication_id,
    generation: work.generation,
    ...(sparseDispatch && { authorizeSparseDispatch: sparseDispatch.authorize }),
  };
  const commit = async (write: (tx: CommandTransaction) => Promise<boolean>) =>
    (
      await runCommand(pool, { maintenance: true, partition: attempt.partition }, async (tx) => {
        if (!(await write(tx))) return noEffect(false);
        return { value: true, events: [publicationProgress(attempt)] };
      })
    ).value;
  const progress = (changed: boolean): RelationPublicationStep => (changed ? 'advanced' : 'waiting');
  const transition = (action: PublicationTransition) =>
    commit(async (tx) => {
      const advanced = await advanceRelationPublication(tx, attempt, action);
      if (advanced && action === 'complete') await sparseDispatch?.complete(tx);
      return advanced;
    });
  // Finishing native deliveries only needs the exact receiving plan, even if History removed the original payload.
  if (work.phase === 'retiring' || work.phase === 'settling') {
    const delivery = await deliverRelationPublicationPage(pool, attempt, 'settle');
    if (delivery !== 'idle') return progress(delivery === 'delivered');
    if (work.phase === 'settling') {
      if (work.scan_pending)
        return progress(await commit(async (tx) => (await pruneSparseScan.run(tx, attemptInput(attempt))).length > 0));
      return (await transition('complete')) ? 'complete' : 'waiting';
    }
    await transition('abandoned');
    return 'waiting';
  }
  const source = relationPublicationSource(envelope, work);
  if (!source) return 'waiting';
  try {
    const withdrawn = new Set(work.withdrawn_candidates);
    if (work.phase === 'armed' || work.phase === 'projected') {
      const pending = work.withdrawal as RelationWithdrawal | null;
      const observed = pending ? undefined : await readPublicationCandidateState(pool, source, withdrawn);
      if (!pending && !observed) return 'waiting';
      const candidate = observed?.candidate;
      const withdrawal = pending ?? (candidate ? { candidate, inbound: false, after: null, page: null } : null);
      // Historical receivers are outside the direct sparse footprint.
      if (withdrawal)
        return sparseDispatch
          ? 'waiting'
          : progress(await stepRelationWithdrawal(pool, source, attempt, work, withdrawal));
      if (
        sparseDispatch &&
        !source.localCredit &&
        !source.globalVisibility &&
        observed?.withheld &&
        (work.phase === 'armed' || work.repair_page)
      )
        return 'withheld';
    }
    switch (work.phase) {
      case 'queued':
        return progress((await prepareRelationPublication(pool, envelope, sparseDispatch !== undefined)) !== null);
      case 'arming': {
        const delivery = await deliverRelationPublicationPage(pool, attempt, 'arm');
        if (delivery === 'idle') return progress(await transition('armed'));
        return progress(delivery === 'delivered');
      }
      case 'armed':
        return progress(
          (!!source.localCredit || (await project(source, attempt, withdrawn))) && (await transition('projected')),
        );
      case 'projected': {
        if (work.repair_exhausted) return progress(await transition('settling'));
        if (!work.repair_page) {
          const page = source.changes.every(({ statement }) => withdrawn.has(statement))
            ? null
            : await repair.plan(source, work.after_context);
          return progress(
            page !== undefined &&
              (await commit((tx) =>
                planRelationRepairPage(tx, attempt, work.after_context, page, source.changes.length),
              )),
          );
        }
        const page = work.repair_page as RelationRepairPage;
        return progress(
          (await repair.apply(envelope, source, attempt, page, withdrawn)) &&
            (await commit((tx) => checkpointRelationPublication(tx, attempt, work.after_context, page.through))),
        );
      }
    }
  } catch (error) {
    if (error instanceof RelationPublicationSourceUnavailableError) return 'waiting';
    if (!(error instanceof RelationReceiverStaleError)) throw error;
    const latest = await readRelationPublication(pool, envelope);
    // A concurrent projector may already have moved the source. A lost hold on
    // the same attempt needs recovery before this origin can advance.
    if (latest?.generation === work.generation && latest.phase === work.phase) throw error;
  }
  return 'waiting';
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
  return (await planRepair.run(tx, { ...attemptInput(attempt), previous, page })) !== null;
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
  return (await checkpointPublication.run(tx, { ...attemptInput(attempt), previous, after })) !== null;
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
  const received = await runCommand(pool, { maintenance: true, partition: receiverPartition }, async (tx) => {
    if (settle) {
      if (!(await settleRelationReceiver(tx, publication, ranges))) {
        throw new Error('The receiving scope could not settle this publication generation');
      }
    } else if (!(await armRelationReceiver(tx, publication, ranges))) return noEffect(false);
    return { value: true, events: [progress] };
  });
  const source = await runCommand(pool, { maintenance: true, partition: attempt.partition }, async (tx) => {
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

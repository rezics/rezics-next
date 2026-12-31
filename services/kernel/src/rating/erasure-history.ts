import type { TSchema } from 'typebox';
import { Value } from 'typebox/value';
import { lockHistoryBarrier } from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryFamilySource,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../history/contract/index.ts';
import { memoizedValue } from '../memoized.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import {
  CLASSIFICATION_BALLOT_CHANGED,
  CLASSIFICATION_BALLOT_CLEANUP,
  IDENTITY_RATING_VOTE_EVENT,
  RATING_EVENTS,
} from './events.ts';
import {
  CONTINUATION,
  ratingAuthority,
  ratingEventMatches,
  ratingSources,
  type RatingKind,
} from './history-command.ts';
import eventWitness from './erasure-history-event.sql';
import receiptWitness from './erasure-history-receipt.sql';

const SEGMENT_PAGE = 'com.rezics.rating.segment.page.v1';
const REALM_CHANGED = 'com.rezics.rating.voter-realm.changed.v1';
const ELIGIBILITY_CHANGED = 'com.rezics.rating.eligibility.changed.v1';
const voterProjection = {
  home: 'actor',
  role: 'voter',
  events: [ELIGIBILITY_CHANGED, SEGMENT_PAGE, REALM_CHANGED],
} as const;

function ratingHistory() {
  return memoizedValue(ratingHistory, () => {
    const commands = Object.keys(ratingSources()) as RatingKind[];
    const events = new Set<string>(Object.values(ratingSources()).flatMap<string>((source) => source.events));
    const projections = new Map<string, 'actor' | 'voter'>([
      [IDENTITY_RATING_VOTE_EVENT, 'voter'],
      [CLASSIFICATION_BALLOT_CHANGED, 'actor'],
      [CLASSIFICATION_BALLOT_CLEANUP, 'actor'],
    ]);
    for (const event of voterProjection.events) {
      events.add(event);
      projections.set(event, 'voter');
    }

    // Registration covers the current writers. Older receipt and SDK copies
    // retain their own obligations. The continuation belongs to Semantic.
    const inventory = {
      converted: {
        receipts: [...commands, 'rating.segment.page', 'rating.voter-realm.membership'],
        events: [...events].filter((type) => type !== CONTINUATION),
        durableWork: [],
      },
      incomplete: {
        receipts: [
          'rating.voter-eligibility.event',
          'rating.classification-ballot.lifecycle',
          'rating.classification-ballot.project',
          'rating.classification-ballot.cleanup',
          'rating.segment.pending.start',
          'rating.segment.pending.finish',
          'rating.subject-merge.page',
        ],
        events: ['com.rezics.rating.erasure-page.applied.v1'],
        durableWork: [
          'rating_aggregate',
          'rating_voter_realms',
          'rating_voter_eligibility',
          'rating_segment_job',
          'rating.segmentJob',
          'rating_subject_merge_job',
          'rating.subjectMerge',
        ],
      },
      nonPersonalEvents: [
        'com.rezics.rating.aggregate.applied.v1',
        'com.rezics.rating.classification-aggregate.changed.v1',
        'com.rezics.rating.erasure-progressed.v1',
        'com.rezics.rating.population.pending.v1',
        'com.rezics.rating.population-total.delivery.v1',
        'com.rezics.rating.prior_epoch.work.v1',
        'com.rezics.rating.public_figure.changed.v1',
        'com.rezics.rating.realm_rank.changed.v1',
        'com.rezics.rating.subject-merge.page.v1',
      ],
      nonPersonalEffects: ['rating_population_total', 'rating_public_figure'],
      semanticContinuation: CONTINUATION,
    } as const;

    return { commands, events, projections, inventory };
  });
}

/** Converted producers only. Registration cannot establish a historical cut. */
export function RATING_HISTORY_FAMILY_SOURCES(): readonly HistoryFamilySource[] {
  const { receipts, events } = ratingHistory().inventory.converted;
  return [
    ...receipts.map((producer) => ({ artifactType: 'command-receipt/v1' as const, producer, version: 1 })),
    ...events.map((producer) => ({ artifactType: 'outbox-event/v1' as const, producer, version: 1 })),
  ];
}

const gap = { ready: false, gap: 'rating-native-association-unavailable' } as const;

function association(artifact: HistoryArtifact, barrier: HistoryBarrier, kind: RatingKind) {
  if (
    artifact.locator.artifactType === 'durable-work/v1' ||
    artifact.locator.partitionNo !== artifact.partition ||
    !artifact.accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute)
  )
    return;
  return ratingAuthority(artifact.accounts, ratingSources()[kind], artifact.partition);
}

// Service projections carry one exact role per slot, even when a merge
// changes several voters in one envelope. There is no acting principal.
function projectionOwner(artifact: HistoryArtifact, barrier: HistoryBarrier, role: 'actor' | 'voter') {
  const [owner] = artifact.accounts;
  if (
    !owner ||
    artifact.accounts.length !== 1 ||
    owner.roles !== ACCOUNT_ROLE_BITS[role] ||
    owner.accountId !== barrier.accountId ||
    owner.accountRoute !== barrier.accountRoute ||
    routeOf(owner.accountId) !== owner.accountRoute ||
    partitionOf(owner.accountRoute) !== artifact.partition ||
    artifact.locator.artifactType === 'durable-work/v1' ||
    artifact.locator.partitionNo !== artifact.partition
  )
    return;
  return owner;
}

export function registerRatingHistoryConsumers(
  history: HistoryRegistry,
  lockRatingImportRelease: (tx: HistoryTransaction, voterId: string) => Promise<boolean>,
  verifyRatingContinuation: (
    tx: HistoryTransaction,
    key: { partitionNo: number; position: bigint; eventSeq: number },
  ) => Promise<boolean>,
) {
  const { commands, events, projections, inventory } = ratingHistory();
  const sources = ratingSources();
  const all = [...inventory.converted.events, ...inventory.incomplete.events, ...inventory.nonPersonalEvents];
  const catalogue: Readonly<Record<string, TSchema>> = RATING_EVENTS();
  if (
    all.length !== Object.keys(catalogue).length ||
    new Set(all).size !== all.length ||
    all.some((type) => !Object.hasOwn(catalogue, type))
  )
    throw new TypeError('Incomplete Rating history inventory');

  for (const name of inventory.converted.receipts) {
    const projection = name === 'rating.segment.page' || name === 'rating.voter-realm.membership';
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(tx, artifact, barrier) {
        const key = artifact.locator;
        const owner = projection
          ? projectionOwner(artifact, barrier, 'voter')
          : association(artifact, barrier, name)?.actor;
        if (
          !owner ||
          key.artifactType !== 'command-receipt/v1' ||
          key.commandKindId !== COMMAND_HISTORY_KINDS[name] ||
          key.principalKind !== 'account' ||
          key.principalId !== owner.accountId ||
          (projection && !(await lockHistoryBarrier(tx, barrier)))
        )
          return gap;
        const receipt = await receiptWitness.run(tx, {
          partition_no: key.partitionNo,
          command_kind: name,
          principal_id: key.principalId,
          storage_key: 'rk1.' + key.keyVersion + '.' + Buffer.from(key.keyToken, 'hex').toString('base64url'),
          kind_id: key.commandKindId,
          owner_count: artifact.accounts.length,
        });
        if (!receipt) return gap;
        // Imported score reconciliation consumes this response, even after
        // the provider payload has been scrubbed. The Library graph retires
        // all four native import owners before its independent History check.
        if (name === 'rating.vote.put' && !(await lockRatingImportRelease(tx, owner.accountId)))
          return { ready: false, gap: 'rating-import-consumption-pending' };
        return { ready: true };
      },
    });
  }
  for (const name of events) {
    const origins = commands.filter((kind) => sources[kind].events.some((event) => event === name));
    const first = origins[0];
    const source = first ? sources[first] : voterProjection;
    const role = projections.get(name);
    const schema = catalogue[name];
    if (origins.some((kind) => sources[kind].home !== source.home || sources[kind].role !== source.role))
      throw new TypeError('Ambiguous Rating history event');
    history.registerOwner({
      name,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(tx, artifact, barrier) {
        const key = artifact.locator;
        const projection = role && projectionOwner(artifact, barrier, role);
        const owner = projection ?? (first && association(artifact, barrier, first)?.actor);
        // A Realm promotion may follow a membership change or a segment
        // page. Vote changes in a merge retain their individual slot numbers.
        if (
          !owner ||
          key.artifactType !== 'outbox-event/v1' ||
          ((name === SEGMENT_PAGE || name === ELIGIBILITY_CHANGED) && key.eventSeq !== 0) ||
          (name === REALM_CHANGED && key.eventSeq > 1)
        )
          return gap;
        const row = await eventWitness.run(tx, {
          partition_no: key.partitionNo,
          position: key.position.toString(),
          event_seq: key.eventSeq,
          event_type: name,
          owner_count: artifact.accounts.length,
          maintenance_actor: projection !== undefined,
          actor_id: owner.accountId,
          ballot: name === CLASSIFICATION_BALLOT_CHANGED || name === CLASSIFICATION_BALLOT_CLEANUP,
          vote: name === IDENTITY_RATING_VOTE_EVENT,
          continuation: name === CONTINUATION,
        });
        if (!row) return { ready: false, gap: 'rating-event-consumption-pending' };
        if (
          row.payloadState === 'present' &&
          ((name !== CONTINUATION && (!schema || !Value.Check(schema, row.data))) ||
            !ratingEventMatches(
              source,
              {
                type: name,
                ...(row.subject === null ? {} : { subject: row.subject }),
                data: row.data,
              },
              key.partitionNo,
              owner.accountId,
            ))
        )
          return gap;
        if (name === CONTINUATION && !(await verifyRatingContinuation(tx, key)))
          return { ready: false, gap: 'rating-repair-continuation-pending' };
        return { ready: true };
      },
    });
  }
}

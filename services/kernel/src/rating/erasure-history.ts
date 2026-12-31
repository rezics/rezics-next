import {
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryFamilySource,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../history/contract/index.ts';
import { memoizedValue } from '../memoized.ts';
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

function ratingHistory() {
  return memoizedValue(ratingHistory, () => {
    const commands = Object.keys(ratingSources()) as RatingKind[];
    const userEvents = [...new Set<string>(Object.values(ratingSources()).flatMap<string>((source) => source.events))];
    const mixedEvents: readonly string[] = [
      IDENTITY_RATING_VOTE_EVENT,
      CLASSIFICATION_BALLOT_CHANGED,
      CLASSIFICATION_BALLOT_CLEANUP,
    ];

    /** User commands, projection commands and the SDK own separate physical copies.
     * Mixed events have a converted user path and a maintenance path that must still
     * run after T. The continuation's event family is Semantic, not Rating. */
    const inventory = {
      converted: {
        receipts: commands,
        events: userEvents.filter((type) => type !== CONTINUATION && !mixedEvents.includes(type)),
        durableWork: [],
      },
      incomplete: {
        receipts: [
          'rating.voter-eligibility.event',
          'rating.voter-realm.membership',
          'rating.classification-ballot.lifecycle',
          'rating.classification-ballot.project',
          'rating.classification-ballot.cleanup',
          'rating.segment.page',
          'rating.segment.pending.start',
          'rating.segment.pending.finish',
          'rating.subject-merge.page',
        ],
        events: [
          ...mixedEvents,
          'com.rezics.rating.eligibility.changed.v1',
          'com.rezics.rating.segment.page.v1',
          'com.rezics.rating.voter-realm.changed.v1',
          'com.rezics.rating.erasure-page.applied.v1',
        ],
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

    return { commands, userEvents, inventory };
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

export function registerRatingHistoryConsumers(
  history: HistoryRegistry,
  lockRatingImportRelease: (tx: HistoryTransaction, voterId: string) => Promise<boolean>,
  verifyRatingContinuation: (
    tx: HistoryTransaction,
    key: { partitionNo: number; position: bigint; eventSeq: number },
  ) => Promise<boolean>,
) {
  const { commands, userEvents, inventory } = ratingHistory();
  const sources = ratingSources();
  const all = [...inventory.converted.events, ...inventory.incomplete.events, ...inventory.nonPersonalEvents];
  const catalogue = RATING_EVENTS();
  if (
    all.length !== Object.keys(catalogue).length ||
    new Set(all).size !== all.length ||
    all.some((type) => !Object.hasOwn(catalogue, type))
  )
    throw new TypeError('Incomplete Rating history inventory');

  for (const name of commands)
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(tx, artifact, barrier) {
        const key = artifact.locator;
        const authority = association(artifact, barrier, name);
        if (
          !authority ||
          key.artifactType !== 'command-receipt/v1' ||
          key.commandKindId !== COMMAND_HISTORY_KINDS[name] ||
          key.principalKind !== 'account' ||
          key.principalId !== authority.actor.accountId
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
        if (name === 'rating.vote.put' && !(await lockRatingImportRelease(tx, authority.actor.accountId)))
          return { ready: false, gap: 'rating-import-consumption-pending' };
        return { ready: true };
      },
    });
  for (const name of userEvents) {
    const origins = commands.filter((kind) => sources[kind].events.some((event) => event === name));
    const first = origins[0]!;
    const source = sources[first];
    if (origins.some((kind) => sources[kind].home !== source.home || sources[kind].role !== source.role))
      throw new TypeError('Ambiguous Rating history event');
    history.registerOwner({
      name,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(tx, artifact, barrier) {
        const key = artifact.locator;
        const authority = association(artifact, barrier, first);
        if (!authority || key.artifactType !== 'outbox-event/v1') return gap;
        const row = await eventWitness.run(tx, {
          partition_no: key.partitionNo,
          position: key.position.toString(),
          event_seq: key.eventSeq,
          event_type: name,
          owner_count: artifact.accounts.length,
          ballot: name === CLASSIFICATION_BALLOT_CHANGED || name === CLASSIFICATION_BALLOT_CLEANUP,
          vote: name === IDENTITY_RATING_VOTE_EVENT,
          continuation: name === CONTINUATION,
        });
        if (!row) return { ready: false, gap: 'rating-event-consumption-pending' };
        if (
          row.payloadState === 'present' &&
          !ratingEventMatches(
            source,
            {
              type: name,
              ...(row.subject === null ? {} : { subject: row.subject }),
              data: row.data,
            },
            key.partitionNo,
            authority.actor.accountId,
          )
        )
          return gap;
        if (name === CONTINUATION && !(await verifyRatingContinuation(tx, key)))
          return { ready: false, gap: 'rating-repair-continuation-pending' };
        return { ready: true };
      },
    });
  }
}

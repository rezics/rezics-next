import { memoizedValue } from '../memoized.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryFamilySource,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../history/contract/index.ts';
import {
  contextCreated,
  semanticBookCardTypes,
  semanticBootstrapTypes,
  semanticDirectoryTypes,
  semanticLocatorTypes,
  statementVisibilityChanged,
  subjectCreated,
  subjectVisibilityChanged,
} from './effect-types.ts';
import {
  IDENTITY_RATING_REPAIR_CONTINUATION,
  LINK_KEYS_CHANGED,
  LINKS_CHANGED,
  LINKS_MOVING,
  LINKS_PROJECTED,
  LINKS_VISIBILITY_CHANGED,
  RECORD_DELETED,
  RECORD_RESTORED,
  RELATION_FACET_CHANGED,
  SUBJECT_ADOPTED,
  SUBJECT_IMPORT_BOUND,
  SUBJECT_MERGED,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_REPAIR_REQUESTED,
  SUBJECT_REVISED,
} from './events.ts';
import readConsumers from './erasure-history.sql';

// Interactive response receipts only. Merge admission returns an operation ID.
// Its native identity job owns its own input and never reads the HTTP response.
const responses = [
  'context.create',
  'context:delete',
  'context:restore',
  'definitions.extension.publish',
  'definitions.extension.activate',
  'subject.create',
  'subject.batch_create',
  'subject.propose',
  'subject.decide',
  'subject.adopt',
  'subject.batch_propose',
  'subject.batch_retract',
  'subject.terms',
  'subject.report_source_update',
  'subject.update_identity',
  'subject.edit_count',
  'subject.maintain_word_count',
  'subject.hide',
  'subject.take_down',
  'subject.restore',
  'subject.merge',
  'statement.hide',
  'statement.take_down',
  'statement.restore',
  'statement.disclose',
  'statement.retract',
  'semantic.contribution.delete',
  'semantic.contribution.restore',
  'definitions.publish',
  'definitions.activate',
  'source_record.set_metadata',
] as const;

function semanticEvents(): readonly string[] {
  return memoizedValue(semanticEvents, () =>
    Object.freeze([
      subjectCreated,
      SUBJECT_REVISED,
      SUBJECT_ADOPTED,
      SUBJECT_IMPORT_BOUND,
      SUBJECT_MERGED,
      RELATION_FACET_CHANGED,
      SUBJECT_PAGE_DEPENDENCIES_CHANGED,
      SUBJECT_PAGE_REPAIR_REQUESTED,
      subjectVisibilityChanged,
      statementVisibilityChanged,
      'com.rezics.subject.statement_disclosed.v1',
      'com.rezics.statement.proposed.v1',
      'com.rezics.statement.accepted.v1',
      'com.rezics.statement.rejected.v1',
      'com.rezics.statement.retracted.v1',
      LINKS_CHANGED,
      LINK_KEYS_CHANGED,
      LINKS_VISIBILITY_CHANGED,
      LINKS_MOVING,
      LINKS_PROJECTED,
      contextCreated,
      RECORD_DELETED,
      RECORD_RESTORED,
      'com.rezics.semantic.context-directory.changed.v1',
      'com.rezics.semantic.provider-review.projected.v1',
      'com.rezics.semantic.composite.registered.v1',
      'com.rezics.definitions.published.v1',
      'com.rezics.definitions.activated.v1',
      'com.rezics.source-record.metadata-changed.v1',
      'com.rezics.source-update.reported.v1',
    ]),
  );
}

export function SEMANTIC_HISTORY_SOURCES(): readonly HistoryFamilySource[] {
  return memoizedValue(SEMANTIC_HISTORY_SOURCES, () =>
    Object.freeze([
      ...responses.map((producer) => ({ artifactType: 'command-receipt/v1' as const, producer, version: 1 })),
      // Only the original voter command can carry the selected originals.
      // Maintenance wakes carry coordinates and recover those originals locally.
      ...[...semanticEvents(), IDENTITY_RATING_REPAIR_CONTINUATION].map((producer) => ({
        artifactType: 'outbox-event/v1' as const,
        producer,
        version: 1,
      })),
    ]),
  );
}

/** Rating verifies the original votes and command. Semantic resolves its own
 * repair continuation, locator delivery and the relay checkpoint for that slot. */
export async function verifyRatingContinuation(
  tx: HistoryTransaction,
  key: { partitionNo: number; position: bigint; eventSeq: number },
): Promise<boolean> {
  const row = await readConsumers.run(tx, {
    partition_no: key.partitionNo,
    position: key.position.toString(),
    event_seq: key.eventSeq,
    event_type: IDENTITY_RATING_REPAIR_CONTINUATION,
    effects: ['identity_rating_repair_continuation'],
    projections: ['effects'],
  });
  return row?.ready === true;
}

function includesAccount(artifact: HistoryArtifact, barrier: HistoryBarrier) {
  return artifact.accounts.some(
    ({ accountId, accountRoute, roles }) =>
      accountId === barrier.accountId && accountRoute === barrier.accountRoute && roles !== 0,
  );
}

export function registerSemanticHistoryConsumers(history: HistoryRegistry) {
  for (const name of responses) {
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        const { locator, partition, accounts } = artifact;
        if (
          locator.artifactType !== 'command-receipt/v1' ||
          locator.partitionNo !== partition ||
          locator.commandKindId !== COMMAND_HISTORY_KINDS[name] ||
          locator.principalKind !== 'account' ||
          !accounts.some((a) => a.accountId === locator.principalId && (a.roles & ACCOUNT_ROLE_BITS.actor) !== 0) ||
          !includesAccount(artifact, barrier)
        )
          return { ready: false, gap: 'semantic-receipt-scope-unavailable' };
        return { ready: true };
      },
    });
  }

  const locatorTypes = new Set(semanticLocatorTypes());
  const linkInputs = new Set<string>([LINK_KEYS_CHANGED, LINKS_VISIBILITY_CHANGED, LINKS_MOVING, SUBJECT_MERGED]);
  const pageInputs = new Set<string>([SUBJECT_PAGE_DEPENDENCIES_CHANGED, SUBJECT_PAGE_REPAIR_REQUESTED]);
  const localEffects = [
    ['semantic_book_card_publication', semanticBookCardTypes()],
    ['identity_epoch_bootstrap', semanticBootstrapTypes()],
    ['semantic_context_directory', semanticDirectoryTypes()],
  ] as const;
  for (const name of semanticEvents()) {
    // The link receiver also checks publication completion and retired origin input.
    if (name === LINKS_CHANGED) continue;
    if (!locatorTypes.has(name)) throw new TypeError('Semantic event has no installed locator subscription');
    const effects = localEffects.filter(([, types]) => types.includes(name)).map(([effect]) => effect);
    const projections = ['effects'];
    if (linkInputs.has(name)) projections.push('semantic_links');
    if (pageInputs.has(name)) projections.push('semantic_subject_page_publication');
    history.registerOwner({
      name,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(tx, artifact, barrier) {
        const { locator } = artifact;
        if (
          locator.artifactType !== 'outbox-event/v1' ||
          locator.partitionNo !== artifact.partition ||
          !includesAccount(artifact, barrier)
        )
          return { ready: false, gap: 'semantic-outbox-scope-unavailable' };
        const row = await readConsumers.run(tx, {
          partition_no: artifact.partition,
          position: locator.position.toString(),
          event_seq: locator.eventSeq,
          event_type: name,
          effects,
          projections,
        });
        return row?.ready ? { ready: true } : { ready: false, gap: 'semantic-outbox-consumers-pending' };
      },
    });
  }
}

import type { CommandTransaction } from '../../command/command.ts';
import {
  AGENT_IDENTITY_WORK_OWNER,
  COMMAND_HISTORY_KINDS,
  LIBRARY_BULK_TARGET_COMMAND_KIND,
  EVENT_CLASSIFICATIONS,
  TECHNICAL_EVENT_SUBJECTS,
  type HistoryArtifactType,
  type HistoryFamilySource,
  type HistoryProducerFamily,
  type HistoryRegistry,
  nativeHistoryProducerFamily,
} from '../contract/index.ts';

import { LIBRARY_BULK_TARGET_HISTORY_OWNER } from './library-bulk-receipt-owner.ts';

const profiles = new WeakMap<HistoryRegistry, string>();
const artifacts = ['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1'] as const;

// Names without an unambiguous public family. Membership in these catalogues
// grants no readiness. Unknown physical writers, unnamed work and all former
// versions retain an independent obligation under the origin and SDK guards.
const aliases = new Map<string, HistoryProducerFamily>([
  // Access owns the venue and participant deletion inventory.
  ['opening', 'access'],
  ['progress_session', 'library'],
  ['context', 'semantic'],
  ['context:delete', 'semantic'],
  ['context:restore', 'semantic'],
  ['definitions', 'semantic'],
  ['source_record', 'semantic'],
  ['source-record', 'semantic'],
  ['source-update', 'semantic'],
  ['statement', 'semantic'],
  ['subject', 'semantic'],
  ['zone', 'zones'],
  ['history', 'access'],
  ['application-data', 'access'],
]);

function familyOf(name: string) {
  const base = name.startsWith('com.rezics.') ? name.slice(11) : name;
  // Recent searches are account-private preferences. The Search participant
  // separately owns the actual query rows and their physical copies.
  if (base.startsWith('search.recent.') || base === 'search.recent-changed.v1' || base === 'search.erasure.progress.v1')
    return 'access';
  if (
    base === 'search.identity_writer.changed.v1' ||
    base === 'search.trending.changed.v1' ||
    base === 'search.discovery.credit-position-advanced.v1' ||
    base === 'search.credit-holder-refresh.v1' ||
    base === 'search.growth.freshness.v1' ||
    base === 'search.growth.reconcile.v1'
  )
    return 'semantic';
  return nativeHistoryProducerFamily(name) ?? aliases.get(base.split('.')[0]!);
}

const former: Partial<Record<HistoryProducerFamily, readonly string[]>> = {
  access: ['account_erasure', 'account_erasure_native', 'access.erasure', 'access.erasure.native'],
  imports: ['imports_erasure'],
  library: ['library_account_erasure'],
  community: ['community_account_erasure', 'community_party_locator'],
  content: [
    'content_account_erasure',
    'content_author_item',
    'content_report_reporter',
    'content_party_locator',
    'content_community_poll_ballot_locator',
    'content_account_upload_index',
    'content_publication_frequency_shadow',
  ],
  semantic: ['semantic_erasure', 'semantic_erasure_locator', 'semantic_context_directory'],
};

function familySources(family: HistoryProducerFamily): HistoryFamilySource[] {
  const sources = new Map<string, HistoryFamilySource>();
  const add = (artifactType: HistoryArtifactType, producer: string) =>
    sources.set(artifactType + ':' + producer, { artifactType, producer, version: 1 });
  for (const producer of Object.keys(COMMAND_HISTORY_KINDS))
    if (familyOf(producer) === family) add('command-receipt/v1', producer);
  for (const producer of Object.keys(EVENT_CLASSIFICATIONS))
    if (familyOf(producer) === family) add('outbox-event/v1', producer);
  if (family === 'access') add('durable-work/v1', AGENT_IDENTITY_WORK_OWNER);
  if (family === 'commerce') {
    for (const producer of [
      'commerce.checkout.create',
      'commerce.checkout.record',
      'commerce.checkout.refresh',
      'commerce.checkout.apply',
      'commerce.royalty.record',
      'commerce.payout.mark_paid',
    ])
      add('command-receipt/v1', producer);
  }
  for (const producer of former[family] ?? []) add('durable-work/v1', producer);
  return [...sources.values()];
}

/** Physical ingress covers all three artifact types, including a closed
 * producer with no current writes. A certificate requires the guarded origin,
 * sealed source prefix and the Work owner's original SDK cut on each home.
 * A catalogue entry alone cannot create any of these records. */
export function registerHistoryWriterFamilies(history: HistoryRegistry) {
  for (const family of history.requiredFamilies) {
    if (family === 'zones') continue; // Zone compares its own closed catalogue.
    history.registerFamilySources(family, 2, familySources(family));
    history.registerCoverage(family, artifacts);
  }
  if (history.gaps().length || history.familyDefinitions().length !== history.requiredFamilies.length)
    throw new TypeError('Incomplete installed History writer catalogue');
  profiles.set(history, history.digest());
}

/** Record the complete installed roster, never a custom/test registration.
 * Replacement and its registry-domain change commit together. */
export async function installHistoryWriterPolicy(tx: CommandTransaction, history: HistoryRegistry) {
  const digest = profiles.get(history);
  if (digest === undefined) return;
  if (digest !== history.digest()) throw new Error('History writer roster changed after registration');
  await installWriterTypes(tx, history);
  await tx.query(
    `INSERT INTO core.history_writer_policy(singleton,registry_digest) VALUES(true,$1)
       ON CONFLICT(singleton) DO UPDATE SET registry_digest=EXCLUDED.registry_digest
       WHERE core.history_writer_policy.registry_digest<>EXCLUDED.registry_digest`,
    [digest],
  );
}

type WriterType = { producer: string; kind_id: number; variant: string };
const keyOf = (row: WriterType) => JSON.stringify([row.producer, Number(row.kind_id), row.variant]);

/** The physical ledger outlives payload deletion. A producer first observed
 * before composition or removed by a later release is rechecked against the
 * exact deployed key, including numeric receipt identity and writer shape. */
async function installWriterTypes(tx: CommandTransaction, history: HistoryRegistry) {
  const current = new Map<string, WriterType>();
  const add = (producer: string, kind_id: number, variant: string) => {
    const row = { producer, kind_id, variant };
    current.set(keyOf(row), row);
  };
  for (const definition of history.familyDefinitions())
    for (const source of definition.sources) {
      const { producer, artifactType } = source;
      if (artifactType === 'durable-work/v1' || source.version !== 1) continue;
      const id =
        artifactType === 'outbox-event/v1' ? 0 : COMMAND_HISTORY_KINDS[producer as keyof typeof COMMAND_HISTORY_KINDS];
      if (id === undefined) continue;
      if (artifactType === 'command-receipt/v1' && producer === 'access.standing-parent.setup') {
        add(producer, id, 'technical');
        continue;
      }
      const owner = producer === LIBRARY_BULK_TARGET_COMMAND_KIND ? LIBRARY_BULK_TARGET_HISTORY_OWNER : producer;
      if (history.owner(artifactType, owner)) {
        add(producer, id, 'associated');
        if (producer === 'content.report.create' || producer === 'com.rezics.content.report.created.v1')
          add(producer, id, 'anonymous-report');
      }
      if (
        artifactType === 'outbox-event/v1' &&
        (EVENT_CLASSIFICATIONS[producer as keyof typeof EVENT_CLASSIFICATIONS]?.kind === 'non-personal' ||
          Object.hasOwn(TECHNICAL_EVENT_SUBJECTS, producer))
      )
        add(producer, id, 'technical');
    }
  let after: [string, number, string] = ['', 0, ''];
  for (;;) {
    const rows: WriterType[] = (
      await tx.query<WriterType>(
        `SELECT producer,kind_id,variant FROM core.history_writer_type
      WHERE approved AND (producer,kind_id,variant)>($1,$2,$3)
      ORDER BY producer,kind_id,variant LIMIT 100 FOR UPDATE`,
        after,
      )
    ).rows;
    const removed = rows.filter((row) => !current.delete(keyOf(row)));
    if (removed.length)
      await tx.query(
        `UPDATE core.history_writer_type t SET approved=false
         FROM jsonb_to_recordset($1) AS old(producer text,kind_id bigint,variant text)
        WHERE (t.producer,t.kind_id,t.variant)=(old.producer,old.kind_id,old.variant)`,
        [JSON.stringify(removed)],
      );
    if (rows.length < 100) break;
    const last = rows.at(-1)!;
    after = [last.producer, Number(last.kind_id), last.variant];
  }
  const entries = [...current.values()];
  for (let start = 0; start < entries.length; start += 100)
    await tx.query(
      `INSERT INTO core.history_writer_type(producer,kind_id,variant,approved)
     SELECT producer,kind_id,variant,true FROM jsonb_to_recordset($1) AS wanted(producer text,kind_id bigint,variant text)
     ON CONFLICT(producer,kind_id,variant) DO UPDATE SET approved=true`,
      [JSON.stringify(entries.slice(start, start + 100))],
    );
}

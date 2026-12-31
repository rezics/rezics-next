import type { CommandTransaction } from '../../command/command.ts';
import {
  AGENT_IDENTITY_WORK_OWNER,
  COMMAND_HISTORY_KINDS,
  EVENT_CLASSIFICATIONS,
  type HistoryArtifactType,
  type HistoryFamilySource,
  type HistoryProducerFamily,
  type HistoryRegistry,
  nativeHistoryProducerFamily,
} from '../contract/index.ts';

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
  if (base.startsWith('search.recent.') || base === 'search.recent-changed.v1') return 'access';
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
  await tx.query(
    `INSERT INTO core.history_writer_policy(singleton,registry_digest) VALUES(true,$1)
       ON CONFLICT(singleton) DO UPDATE SET registry_digest=EXCLUDED.registry_digest
       WHERE core.history_writer_policy.registry_digest<>EXCLUDED.registry_digest`,
    [digest],
  );
}

import type { AccountReference, HistoryLocator } from './locator.ts';
import type { HistoryArtifactType } from './contracts.ts';
import { historyArtifact } from './contracts.ts';
import type { HistoryReceivingContext } from './receiving-types.ts';
import type { HistoryTransaction } from './transaction.ts';
import { COMMAND_HISTORY_KINDS } from './record-vocabulary.ts';

export type HistoryBarrier = Readonly<{ accountId: string; accountRoute: number; version: number; at: string }>;
export type HistoryArtifact = Readonly<{
  partition: number;
  locator: HistoryLocator;
  accounts: readonly AccountReference[];
}>;
export type HistoryReadiness = Readonly<{ ready: true }> | Readonly<{ ready: false; gap: string }>;
export type HistoryOwner = Readonly<{
  name: string;
  artifactType: HistoryArtifactType;
  version: 1;
  /** A change to the installed selected receiver must revisit previously skipped copies. */
  selectedReceiver?: 'account-copy/v1' | 'library-resource/v1' | 'library-progress-record/v1';
  /** Reads exact native consumer obligations in the source transaction. Never a workflow-status test. */
  readiness(
    tx: HistoryTransaction,
    artifact: HistoryArtifact,
    barrier: HistoryBarrier,
    context?: HistoryReceivingContext,
  ): Promise<HistoryReadiness>;
}>;

/** Required producer families, independently of which ones happen to have artifacts today. */
export const HISTORY_PRODUCER_FAMILIES = Object.freeze([
  'access',
  'commerce',
  'community',
  'content',
  'library',
  'rating',
  'semantic',
  'zones',
  'imports',
] as const);
export type HistoryProducerFamily = (typeof HISTORY_PRODUCER_FAMILIES)[number];

/** Installed source declarations include retired names. This bound is independent
 * of the number of copies read or enrolled by one worker page. */
export const MAX_HISTORY_FAMILY_SOURCES = 256;

const platformFamilies = Object.freeze(['access'] as const);

/** Platform runs only the Account command host. A transferred producer outside
 * this inventory is unowned locally and must block the native source scan. */
export function requiredHistoryFamilies(store: 'platform' | 'main' | 'combined'): readonly HistoryProducerFamily[] {
  return store === 'platform' ? platformFamilies : HISTORY_PRODUCER_FAMILIES;
}

// Persisted kinds include context:delete and library.collectionBulk.target.
// Compare those exact receipt keys without changing the other owner namespaces.
function validProducer(type: HistoryArtifactType, name: string) {
  return (
    /^[a-z][a-z0-9_.-]{0,95}$/.test(name) ||
    (type === 'command-receipt/v1' && Object.hasOwn(COMMAND_HISTORY_KINDS, name))
  );
}

/** The owner's complete current AND former native producer inventory. This declaration does
 * not enroll historical data. Each configured home needs separate native source enrollment. */
export type HistoryFamilySource = Readonly<{
  artifactType: HistoryArtifactType;
  producer: string;
  version: number;
}>;
export type HistoryFamilyDefinition = Readonly<{
  family: HistoryProducerFamily;
  version: number;
  sources: readonly HistoryFamilySource[];
  digest: string;
}>;

/** Native producer namespaces with unambiguous ownership. Other names require the owner's
 * explicit manifest; they never acquire a Semantic family merely by elimination. */
export function nativeHistoryProducerFamily(producer: string): HistoryProducerFamily | undefined {
  const namespace = producer.startsWith('com.rezics.') ? producer.slice(11).split('.')[0] : producer.split('.')[0];
  return HISTORY_PRODUCER_FAMILIES.find((family) => family === namespace);
}

/** A registration is an owner declaration of conversion, never an absence proof. Local sealed
 * prefixes, native consumers and Auth completion are checked separately by the receiving runtime. */
export class HistoryRegistry {
  private readonly owners = new Map<string, HistoryOwner>();
  private readonly coverage = new Map<string, ReadonlySet<HistoryArtifactType>>();
  private readonly families = new Map<HistoryProducerFamily, HistoryFamilyDefinition>();
  private closed = false;
  readonly requiredFamilies: readonly HistoryProducerFamily[];

  constructor(store: 'platform' | 'main' | 'combined' = 'combined') {
    this.requiredFamilies = requiredHistoryFamilies(store);
  }

  registerOwner(owner: HistoryOwner): void {
    if (this.closed || !validProducer(owner.artifactType, owner.name)) throw new TypeError('Invalid history owner');
    historyArtifact(owner.artifactType, owner.version);
    const key = `${owner.artifactType}:${owner.name}`;
    if (this.owners.has(key)) throw new TypeError('Duplicate history owner');
    this.owners.set(key, Object.freeze({ ...owner }));
  }

  registerCoverage(family: HistoryProducerFamily, types: readonly HistoryArtifactType[]): void {
    if (this.closed || !this.requiredFamilies.includes(family) || this.coverage.has(family))
      throw new TypeError('Invalid history producer coverage');
    for (const type of types) historyArtifact(type);
    this.coverage.set(family, new Set(types));
  }

  owner(type: HistoryArtifactType, name: string): HistoryOwner | undefined {
    return this.owners.get(`${type}:${name}`);
  }

  registerFamilySources(family: HistoryProducerFamily, version: number, sources: readonly HistoryFamilySource[]): void {
    if (
      this.closed ||
      !this.requiredFamilies.includes(family) ||
      this.families.has(family) ||
      !Number.isSafeInteger(version) ||
      version < 1 ||
      version > 2147483647 ||
      sources.length === 0 ||
      sources.length > MAX_HISTORY_FAMILY_SOURCES
    )
      throw new TypeError('Invalid native history family definition');
    const keys = new Set<string>();
    const fixed = sources
      .map((source) => {
        historyArtifact(source.artifactType);
        const key = `${source.artifactType}:${source.producer}`;
        if (
          !validProducer(source.artifactType, source.producer) ||
          keys.has(key) ||
          !Number.isSafeInteger(source.version) ||
          source.version < 1 ||
          source.version > 2147483647 ||
          (nativeHistoryProducerFamily(source.producer) !== undefined &&
            nativeHistoryProducerFamily(source.producer) !== family) ||
          [...this.families.values()].some((definition) =>
            definition.sources.some(
              (other) => other.artifactType === source.artifactType && other.producer === source.producer,
            ),
          )
        )
          throw new TypeError('Invalid native history family producer');
        keys.add(key);
        return Object.freeze({ artifactType: source.artifactType, producer: source.producer, version: source.version });
      })
      .sort((a, b) => a.artifactType.localeCompare(b.artifactType) || a.producer.localeCompare(b.producer));
    const digest = new Bun.CryptoHasher('sha256').update(JSON.stringify([family, version, fixed])).digest('hex');
    this.families.set(family, Object.freeze({ family, version, sources: Object.freeze(fixed), digest }));
  }

  familyDefinitions(): readonly HistoryFamilyDefinition[] {
    return [...this.families.values()].sort((a, b) => a.family.localeCompare(b.family));
  }

  gaps(): readonly string[] {
    return this.requiredFamilies.flatMap((family) => this.familyGaps(family));
  }

  familyGaps(family: HistoryProducerFamily): readonly string[] {
    if (!HISTORY_PRODUCER_FAMILIES.includes(family)) throw new TypeError('Unknown history producer family');
    return (['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1'] as const)
      .filter((type) => !this.coverage.get(family)?.has(type))
      .map((type) => `${family}:${type}`);
  }

  /** Stable across registration order; a changed owner/version/coverage invalidates old progress. */
  digest(): string {
    return new Bun.CryptoHasher('sha256')
      .update(
        JSON.stringify({
          required: this.requiredFamilies,
          owners: [...this.owners.values()]
            .map(({ name, artifactType, version, selectedReceiver }) =>
              selectedReceiver ? [artifactType, name, version, selectedReceiver] : [artifactType, name, version],
            )
            .sort(),
          coverage: [...this.coverage].map(([family, types]) => [family, [...types].sort()]).sort(),
          families: this.familyDefinitions(),
        }),
      )
      .digest('hex');
  }

  seal(): void {
    this.closed = true;
  }
}

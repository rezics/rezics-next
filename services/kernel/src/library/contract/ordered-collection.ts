import type { CompleteCollectionPopulation } from './source.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from './work-dimensions.ts';

/** One currently eligible curated occurrence. The terminal is the result key.
 * A consumer must not infer permission from a retained witness.
 */
export type CollectionWitness = Readonly<{ terminal: string; original: string; occurrence: string }>;

export type CollectionSlice = Readonly<{
  /** Each terminal settles once. The frontier can retain an undecided group across slices. */
  witnesses: readonly CollectionWitness[];
  /** Opaque Library progress. Only a null successor proves exhaustion. */
  next: string | null;
  work: WorkReceipt;
}>;

/** Only the exact request's opening observation can constrain subsequent disclosure. */
export type OrderedCollectionReader = Readonly<{ basis: string; validUntil: number }>;

/** A single request's authorized native read. The digest binds Library state, never a grant. */
export type OrderedCollectionSource = Readonly<{
  digest: string;
  work: WorkReceipt;
  advance(
    after: string | null,
    limit: number,
    allowance: WorkAllowance,
    reader: OrderedCollectionReader,
  ): Promise<CollectionSlice>;
  /** Include the original and terminal side of every reference, even excluded ones. */
  affected(
    ids: readonly string[],
    allowance: WorkAllowance,
  ): Promise<Readonly<{ affected: boolean; work: WorkReceipt }>>;
  prove(
    witnesses: readonly CollectionWitness[],
    allowance: WorkAllowance,
    reader: OrderedCollectionReader,
  ): Promise<WorkReceipt>;
}>;

/** Each visit reopens authority. A visitor has no authority to settle an owner command. */
export type VisitorCollectionSource = OrderedCollectionSource &
  Readonly<{
    /** The exact shared name order is optional. Only a successful opening pins that plan. */
    titles?(
      format: string,
      allowance: WorkAllowance,
      /** A visit that also uses the live engine must match the builder's allocation. */
      installation?: string,
    ): Promise<Readonly<{ index: CollectionTitleIndex | null; work: WorkReceipt }>>;
    /** Recheck the live source and its visibility even when no witness survived. */
    close(allowance: WorkAllowance): Promise<WorkReceipt>;
  }>;

/** Search binds a normalized key to its original input and this exact build.
 * Both byte strings are private to the publication and its authorized reads. */
export type CollectionTitleKey = Readonly<{ terminal: string; key: Uint8Array; proof: Uint8Array }>;
export type CollectionTitleRow = CollectionWitness & CollectionTitleKey;

/** A shared order supplies no authorization. The parent source still proves every
 * result and closes both membership and the reader's selection. */
export type CollectionTitleIndex = Readonly<{
  build: string;
  installation: string;
  digest: string;
  /** Complete Semantic changes covered by the index, independent of viewer and predicate. */
  lineage: string;
  stamp: string;
  advance(
    start: null | Readonly<{ after: string }> | Readonly<{ at: CollectionWitness; keyDigest: string }>,
    limit: number,
    allowance: WorkAllowance,
    reader: OrderedCollectionReader,
  ): Promise<Readonly<{ witnesses: readonly CollectionTitleRow[]; next: string | null; work: WorkReceipt }>>;
  /** Reopen saved locators against the same build after current disclosure. */
  hydrate(
    witnesses: readonly CollectionWitness[],
    allowance: WorkAllowance,
    reader: OrderedCollectionReader,
  ): Promise<Readonly<{ witnesses: readonly CollectionTitleRow[]; work: WorkReceipt }>>;
  close(allowance: WorkAllowance): Promise<WorkReceipt>;
  /** Close this index and its exact source once. Only a synchronous decline
   * before dispatch leaves the two independent closes available. */
  closeWithSource?(source: VisitorCollectionSource, allowance: WorkAllowance): Promise<WorkReceipt> | undefined;
}>;

/** Structural keys for one exact installation. Visibility is always proved at read time. */
export type CollectionTitleProjector = Readonly<{
  format: string;
  installation: string;
  // Only a completed native proof can withdraw a build. Transport failures reject.
  keys(build: string, terminals: readonly string[]): Promise<readonly CollectionTitleKey[] | 'withdrawn'>;
  confirm(): Promise<void>;
}>;

export type CollectionPopulation =
  | Readonly<{ kind: 'direct'; population: CompleteCollectionPopulation }>
  | Readonly<{ kind: 'visitor'; source: VisitorCollectionSource }>
  | Readonly<{ kind: 'ordered'; source: OrderedCollectionSource }>;

/** Private order bytes compare ascending before the terminal UUID. No response fields are retained. */
export type OrderedCollectionRow = CollectionWitness & Readonly<{ key: Uint8Array }>;

export type OrderedCollectionRequest = Readonly<{
  actor: import('./actors.ts').LibraryAccountActor;
  collectionId: string;
  source: OrderedCollectionSource;
  reservationId: string;
  deadline: number;
  charge(work: WorkDimensions): void;
  /** Canonical reader, predicate, order and release identity. Never raw query text or authority. */
  basis: string;
  /** Current native coverage, including excluded inputs. */
  observation: string;
  /** A continuation can only seek its original sealed episode. */
  episode?: string;
  after?: string;
}>;

export type OrderedCollectionRead = Readonly<{
  kind: 'ready';
  episode: string;
  count: number;
  watermark: string;
  /** Advance only a proved prefix of native changes. No candidate, reader or LRU movement. */
  validateThrough(watermark: string): Promise<void>;
  retire(): Promise<void>;
  /** Seek strictly after the identified row, or the first row when after is null. */
  seek(after: string | null, limit: number, reader: OrderedCollectionReader): Promise<readonly OrderedCollectionRow[]>;
  /** Recheck the exact committed seal and touch it only for a successful read. */
  finish(watermark: string): Promise<void>;
}>;

export type OrderedCollectionClaim = Readonly<{
  kind: 'building';
  episode: string;
  after: string | null;
  watermark: string | null;
  /** Advance only a proved prefix of native changes. No candidate, reader or LRU movement. */
  validateThrough(watermark: string): Promise<void>;
  retire(): Promise<void>;
  /** Optional physical catalogue reader, independent of the caller's query. */
  reader: string | null;
  /** Only after all native checks. Atomically settle ordered rows, reader, frontier and seal. */
  commit(
    input: Readonly<{
      rows: readonly OrderedCollectionRow[];
      next: string | null;
      watermark: string;
      reader: string | null;
    }>,
  ): Promise<void>;
}>;

export type OrderedCollectionTurn = OrderedCollectionRead | OrderedCollectionClaim;

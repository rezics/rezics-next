# Subject page publication interfaces

Use these interfaces with the [feed and repair rules](subject-pages-design.md).
Trace [partition-local delivery](docs/page-delivery.md),
[mutation and writer coverage](docs/page-writers.md) and
[transport and default worker acceptance](docs/page-acceptance.md).
Keep the full `subject-pages.test.ts` and `growth-subject-pages.test.ts` HTTP, mounted runtime and privacy checks.

## Shared internal contract

`subject-page-publication-store.ts` owns the types and all publication-table SQL.
`subject-page-publication.ts` owns the durable algorithm. Both factories receive
`{ pool: Pool; access: Access; clock: KernelClock; routeKey: Uint8Array }`, with the resolved real Access,
not its factory. They bind native selection, moderation, disclosure and owner
readers internally; neither accepts callbacks supplying publication truth.
Factories are synchronous and do no work until a method is called. Kernel composition defers
construction until the feed or mounted publication accessor is first used, then memoizes the actual
production runtime. The existing constructor receives the kernel-resolved native Access before returning;
creating a kernel alone does not resolve Access. Repeated accessor calls return that same runtime.
`routeKey` is required and is the same canonical secret already owned by
`createKernel`/the worker; this adds no kernel dependency. Bootstrap derives
`tupleRoute(routeKey, source, external_id)` for retained imported components.
No registry, default, alternate key or guessed canonical secret is allowed.

```ts
type SubjectKey = { route: number; id: string };
type ComponentKind = 'label' | 'fact' | 'cover' | 'relation';
type ComponentKey = { kind: ComponentKind; key: string };
type Witness = { kind: 'fact' | 'cover' | 'relation'; key: string };
type PublicationSnapshot = {
  generation: string;
  readiness: 'cold' | 'repairing' | 'ready';
  publicEffectiveAt: string | null;
  evidence: 'known' | 'missing';
  completedPosition: string;
  witnesses: Witness[];
};
type PublicationEntry = {
  id: string;
  labels: { language: string; value: string }[];
  lastModified?: string;
  originalLanguage?: string;
};
type PublicationStore = {
  read(subject: SubjectKey): Promise<PublicationSnapshot | null>;
  readCurrent(subject: SubjectKey): Promise<PublicationEntry | null>;
};
function createSubjectPagePublicationStore(input: {
  pool: Pool;
  access: Access;
  clock: KernelClock;
  routeKey: Uint8Array;
}): PublicationStore;
function createSubjectPagePublication(input: {
  pool: Pool;
  access: Access;
  clock: KernelClock;
  routeKey: Uint8Array;
}): {
  requestRebuild(subject: SubjectKey): Promise<void>;
  step(options: { limit: number }): Promise<{
    processed: number;
    next: string | null;
    done: boolean;
  }>;
};
function subjectPagePublicationFor(app: object): ReturnType<typeof createSubjectPagePublication>;
```

`read` is a persisted point read, never a repair or recomputation. It returns
null before publication state exists. Decimal strings represent database bigint
positions and generations losslessly. `readCurrent` is the production current
positive-proof adapter, shared by HTTP and focused acceptance. It returns null
when the original gate fails or none of at most eight stored identities proves
a currently shown non-title component. It uses the public reader's actual
predicates, including target disclosure and tuple fences, and rechecks final
disclosure. It never takes the editor's request audience from ambient state. Reuse
`subjectReadEligibility`/`globalReadEligibility`, exact selected-slot predicates
from `slots.ts`, `readCandidateDisclosure`, current fence checks and keyed
`loadRelated` target gates. Factor a shared explicit public audience if needed;
do not call full-degree `readSubject` to prove a witness. Relation hooks use
the located relation slot identity, never enumerate every slot of a property.
It schedules uncertain missing proof through the durable queue; a ready settled
noindex result or missing historical time alone does not enqueue again.
It reads labels with the existing descriptive cap of 512 and owners in batches
of at most 256. Snapshot readiness and witness identities confer no authority.

Only this current-proof producer supplies optional `originalLanguage`, using
currently disclosed selected preferred names, otherwise normal names, then the
same rank rule for `schema:inLanguage`, in native ordering and with the Web tag
admission rule. Unknown language is absent; label order and meaningful time are
unchanged. HTTP forwards this metadata without another selector.

The technical unfiltered crawler feed preserves one-home raw limit+1 traversal,
short or empty 200 responses and cursor advancement over omitted candidates.
It is outside filtered-list useful-page transport; this exception does not
extend to Zone, TypeList, Collection or library filters.

Component identity is stable: labels use the language tag; fact, cover and
relation keys use the selected candidate/statement UUID, including compact
virtual candidates. A replacement removes the old identity and adds the new
one. Digests cover the public selected value/rank and relevant selection, not
private candidate payloads, private Context state or target-label expansion.
Dependencies include the component kind in their component key encoding
`kind + ':' + key`; a UUID alone cannot collide across kinds. Subject owner keys
are subject UUIDs at `routeOf(id)`; source-fence owner keys use the existing
`fences.ts:fenceKey(sourceTuple(...))` encoding, including route, source,
external ID and field group, at the existing `tupleRoute`. Field-group fences
remain distinct. No new foreign identity namespace is introduced.

The store also exports these transaction-only ports. Types below are internal;
they are not HTTP schemas or an executable task configuration.

```ts
// CommandEvent is the existing type from command/command.ts.
type OwnerKey = { kind: 'subject' | 'source-fence'; route: number; key: string };
type PublicState = { shown: boolean; digest: string | null };
type ComponentTransition = {
  component: ComponentKey;
  before: PublicState;
  after: PublicState;
  dependencies: OwnerKey[];
};
type EvidenceTime = { effectiveAt: string | null; evidence: 'known' | 'missing' };
type RepairPhase = 'bootstrap' | 'descriptive' | 'relations' | 'evidence' | 'replay' | 'done';
type RepairCheckpoint = {
  version: string;
  generation: string;
  phase: RepairPhase;
  sourceKey: string[];
  highWater: string;
  replayPosition: string;
};
function recordSubjectPageTransition(
  tx: CommandTransaction,
  input: {
    subject: SubjectKey;
    changeId: string;
    components: ComponentTransition[];
    outbox: CommandEvent[];
    invalidateGate?: boolean;
  },
): Promise<void>;
function enqueueSubjectPageRepair(
  tx: CommandTransaction,
  input: {
    subject: SubjectKey;
    cause: 'explicit' | 'missing-proof' | 'owner' | 'continuation';
    delivery?: { owner: OwnerKey; changeId: string; eventId: string; time: EvidenceTime };
  },
): Promise<void>;
function commitSubjectPageRepairPage(
  tx: CommandTransaction,
  input: {
    subject: SubjectKey;
    expectedVersion: string;
    checkpoint: RepairCheckpoint;
    components: (ComponentTransition & EvidenceTime)[];
    outbox: CommandEvent[];
    replayedChangeIds: string[];
    witnesses: Witness[];
    complete: boolean;
  },
): Promise<boolean>;
function applySubjectPageOwnerChange(
  tx: CommandTransaction,
  input: {
    owner: OwnerKey;
    changeId: string;
    time: EvidenceTime;
  },
): Promise<void>;
function commitSubjectPageFanoutPage(
  tx: CommandTransaction,
  input: {
    owner: OwnerKey;
    changeId: string;
    expectedVersion: string;
    after: string[];
    subjects: SubjectKey[]; // durable target handoff events, never target writes here
    outbox: CommandEvent[];
    complete: boolean;
  },
): Promise<boolean>;
```

The store additionally exports
`claimSubjectPagePublicationWork(tx: CommandTransaction, input: { partition: number; worker: string;
leaseUntil: string }): Promise<{ kind: 'subject'; subject: SubjectKey;
checkpoint: RepairCheckpoint } | { kind: 'bootstrap'; partition: number;
version: string; after: [number, string] | null } | { kind: 'fanout';
owner: OwnerKey; changeId: string; version: string; after: string[];
time: EvidenceTime } | null>`. This port alone
acquires durable runnable leases using indexed ordered work and `SKIP LOCKED`;
null means no claim in the supplied partition, not global idle while another
live lease remains. Runnable indexes and claims lead with route and are scoped
to that partition. Aggregate readiness visits each of the fixed 4096 partition
homes through bounded metadata, including bootstrap and Relay checkpoints;
there is no global job-table scan, global lease or cross-partition SQL join.

Repair's native source-reader boundary is
`readSubjectPageNativeWindow(client, { subject, phase, after, limit, sentinel })`, where
`phase` is `'descriptive' | 'relations' | 'evidence'`, `after` is `string[]`,
`limit` is the remaining combined budget, and `sentinel: boolean` grants
the still-unused step-wide sentinel allowance. It returns
`{ keys: { sourceKey: string[]; component: ComponentKey }[]; hasMore: boolean }`.
The ordered key window precedes current filtering; the runner advances past
filtered keys and obtains current component state through the existing keyed
native readers. The optional key-only sentinel consumes the step's one shared
sentinel allowance, never a fresh allowance per phase. Bootstrap reuses the
candidate primitive's native source window and commits only through
`commitSubjectPageBootstrapPage`.

Publication replay and owner-home reverse dependencies remain store-owned reads:
`readSubjectPageReplayWindow(client, { subject, after: string, limit: number, sentinel: boolean })`
returns `{ changes: { position: string; changeId: string;
component: ComponentKey | null; before: PublicState; after: PublicState;
time: EvidenceTime }[]; hasMore: boolean }`, and
`readSubjectPageFanoutWindow(client, { owner, after: string[], limit: number, sentinel: boolean })`
reads only `subject_page_owner_dependency` at `owner.route` and returns
`{ edges: { sourceKey: string[]; subject: SubjectKey;
component: ComponentKey }[]; hasMore: boolean }`.
Both use the remaining combined key budget and shared sentinel allowance.
Within each Subject repair transaction the reader resolves the release once and reuses the current public selection
for consecutive components in one slot. It reads retained source owners by candidate key and batches missing provenance
and source-fence lookups. Each component still carries its own digest, dependencies and owner change time.
Replay fetches payloads only for admitted positions. Its optional lookahead contains only a position.
Claimed checkpoint/high-water state comes from the store claim port; replay
and fanout windows cannot mutate it. All component installation, ledger,
publication, lease and checkpoint writes remain exclusively in store ports.
Repair owns phase sequencing and native source SQL, never a second
publication-table writer.

Only the store implements these writers. Callers must already hold the matching
command-partition transaction; ports reject a cross-partition write. Local
`recordSubjectPageTransition` obtains `authoritativeTimeValue(commandTime(tx)!)`
at the live attempt, not `clock()` or a reconstructed revision timestamp. Extend
`updateSubjectIdentity` to accept and forward optional `clock`, as other native
commands already do. The local acceptance advances the clock after real Access
authorization, making a second clock call detectably incorrect.

`changeId` is a stable originating transaction/operation identity; the store
derives per-component ledger IDs from it plus the encoded component identity.
Receipt replay does not enter the mutation body. Duplicate retained evidence or
continuation delivery also cannot append a new transition or advance time.
Equal public before/after state is a no-op. A later proven public transition
establishes a known time even if earlier evidence is missing; replay/rebuild
cannot replace that time with a deployment or worker time. Owner events preserve
their original evidence time through fanout, never semantic consumption time.

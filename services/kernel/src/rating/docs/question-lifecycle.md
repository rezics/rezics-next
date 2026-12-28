# Retire and restore a Realm question

[Kernel Rating](../README.md)

[Lifecycle changes](../question-lifecycle.ts) affect the [selectable directory](../question-directory.ts), current vote admission and [Realm order](realm-order.md). Keep old votes interpretable.

## Realm question lifecycle

Lifecycle belongs to the same authored question but has its own revision. When no lifecycle head exists, a Realm
question is active at lifecycle revision 1. Captions remain on their separate revision head; retirement and
restoration never edit the canonical creation label, measurement revision, meaning, grain, scale or caption.
Global and standard questions have no lifecycle command.

`POST /v1/rating-questions/{questionId}:retire` and `POST /v1/rating-questions/{questionId}:restore` accept
`{ expectedLifecycleRevision }` and `Idempotency-Key`. Both require current native `realm:manage` on the question's
actual Realm before receipt lookup on every attempt. Standard, unknown and concealed questions do not acquire a
synthetic manager. A revision or state conflict returns `409` without changing state or emitting an event. An exact
replay is admitted only while its resulting lifecycle revision remains current; a replay after a later transition
conflicts. Manage revocation denies receipt replay.

Each successful transition writes one lifecycle head, changes eligibility in the active caption index,
advances one per-Realm lifecycle generation and emits the
registered `com.rezics.rating.question.lifecycle-changed.v1` event containing the question, Realm, state, lifecycle
revision and generation. It does not delete votes, enumerate voters or Subjects, or advance figure generations.

An authorized `GET /v1/rating-questions/{questionId}` may return a retired Realm question with
`lifecycle: { state: "retired", revision }`; its current Realm readability check still runs, so this historical
metadata is not admission to cast, rank or select. Unknown and concealed questions remain indistinguishable.
Explicit Realm directories omit retired questions. UUID order consumes their raw keys for bounded progress.
[Name order](questions.md#find-a-question-in-one-realm) seeks only active heads. Both cursors carry the lifecycle
generation and fail with `400` after any retirement or restoration in that Realm, including an empty page.
Default Global directory behavior remains unchanged.

Retirement refuses new vote casts and changes with `409`. A voter with current ordinary vote authority and current
question disclosure can still read their own stored vote and withdraw it through the existing account-owned
command; no private figures or other voters' rows are exposed. Restoration admits new commands at its new active
revision. Preserved votes retain their original question meaning and eligibility.

The native Realm rank source requires an active lifecycle observation for the selected question and rechecks its
exact lifecycle revision before returning. Its cursor is bound to that revision. A retired question produces the
typed `RealmRankQuestionUnavailableError` reason `retired`; missing or stale native prior/source observations
produce `unavailable`; when a pending source has no candidate rows, the page stays unavailable. Existing candidate
rows retain their source `updating` marker. Restoration
reuses existing figures only while the frozen measurement identity and current native prior generation remain
active; otherwise the source stays unavailable until the existing publication producer establishes current
figures. `com.rezics.rating.realm_rank.changed.v1` carries the exact lifecycle revision observed when its figure
was published. The event carries both state and revision. Search owns event handling, selection controls and user
messaging.

### Retire Cost

- **Touches:** One question-home read, current Realm manager preparation, one command receipt, one locked question,
  one same-value question-tuple update, one lifecycle-head upsert, one caption-head eligibility update,
  one Realm-generation upsert and one lifecycle event.
- **Bound:** Constant statements and rows per attempt; no vote or Subject scan. Index and receipt lookup blocks grow
  logarithmically with retained history.
- **Growth check:** `test/rating/question-lifecycle.test.ts` checks one transition and exact replay/revocation behavior;
  physical growth still needs measurement.

### Restore Cost

- **Touches:** The same bounded question, manager, receipt, lifecycle and generation rows as retirement, plus one
  registered event. No figure or voter rows are rewritten.
- **Bound:** Constant statements and rows per attempt; retained lifecycle and receipt indexes grow logarithmically.
- **Growth check:** `test/rating/question-lifecycle.test.ts` checks the active revision and preserved meaning after
  restoration; physical growth still needs measurement.

### Historical point read Cost

- **Touches:** One question primary-key seek joined to its lifecycle and caption heads, then current Realm
  readability under the existing Access path.
- **Bound:** One metadata row regardless of vote history; joined heads are unique by question.
- **Growth check:** The focused lifecycle test compares the returned retired revision with the unchanged authored
  definition; physical growth still needs measurement.

### Work question discovery Cost

With one question in each of 10,000 Realms, checking only joined or rated Realms can miss the
first matching question entirely. The [Work window](../work-question-window.sql) seeks a single
partial index of active Realm Work caption heads at the requested prefix or last consumed pair.
One placement witness covers all 4,096 homes. It must be current on each read. The same repeatable
snapshot covers at most 20 candidate keys plus one lookahead, the
[Realm label batch](../../community/docs/discovery.md#resolve-known-realms) for at most 20 distinct
Realm keys and [one batch of definitions](../work-question-definitions.sql) with caption and lifecycle
points for at most 20 admitted questions. Account, membership and grant preparation uses the native
Access bounds before checkout. Count all control, partition, address and denial work, including
attempts returning no rows. Each definition retains the caption and meaning bounds below.

Positioning grows logarithmically with caption heads. Creation, correction, retirement and
restoration maintain a single additional index key for an eligible head. No per-Realm query or
hidden refill occurs. Traversing 10,000 matching heads at 20 per page takes 500 requests even if
all are withheld. A prefix with no matching heads takes one. `test/rating/public-reads.test.ts`
exercises separate homes, tied names, sparse continuation and lost access on a one-connection
pool. `test/rating/question-directory-currentness.test.ts` covers relabelling and retirement through
the installed client. The growth scenario in `test/rating/growth-question-directory.test.ts`
holds the second page and lookahead fixed across 400, 2,000 and 10,000 distinct Realms.
Physical growth and invisible MVCC work remain unmeasured.

### Selectable directory Cost

- **Touches:** UUID order uses one keyset query with one current caption and lifecycle lookup per question.
  In a club with 10,000 questions, the first Work match could follow 9,999 releases or unrelated captions.
  At 20 per page, UUID browsing could take 500 requests. The [caption query](../question-directory-names.sql)
  instead seeks `(realm_id, grain, name_key, question_id)` on active heads, then reads definitions and lifecycle
  heads by key. Creation records the immutable Realm and grain on the caption head. A correction moves that
  single key and updates the Realm's caption counter. Retirement removes the key and restoration reinserts
  the current caption. A Realm selection reads its generations in that same
  transaction and again after the final native Access check. Every selection performs current caller qualification
  before and after the bounded question snapshot; Access preparation/evaluation and its foreign pools stay outside
  the question-home transaction. The Realm path owns two `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`,
  `SET LOCAL statement_timeout`, `COMMIT` sequences and two partition bindings; Global owns one sequence and binding.
  Native authority SQL, deadline controls and unsuccessful attempts also count toward the complete request cost.
- **Bound:** One grain seeks at most 21 caption heads, including one unconsumed lookahead. A prefix across
  all grains merges at most 4 × 21 heads before hydration. At most 21 definitions and lifecycle rows,
  20 returned active definitions, two Realm generation point reads and two caller qualifications.
  Positioning grows logarithmically with indexed heads. Traversing 10,000 equal active matches at 20 per
  page takes 500 requests, each continuing after the last consumed name and ID. An empty range takes one.
  Empty pages still receive both caller qualifications. Global selection uses generation `0` and the
  same two caller qualifications. Admitted definitions retain the schema's 2,000-code-point meaning and 200-code-point
  current/canonical caption limits; UTF-8 retention and JSON escaping must be charged separately. Physical rows
  visited by native plans and all foreign work still require observation. Caption history, vote history and catalogue
  counts are not read. This bound makes no claim about invisible MVCC work.
- **Growth check:** `test/rating/growth-question-directory.test.ts` measures the Global keyset path at its recorded
  256/1024/4096 scales while independently growing unrelated question rows, measurement identities and closed
  Global authority history. It holds selected keys and page depth fixed and checks physical access paths, row and
  block bounds, one-pool observations, database request/response bytes, serialized response bytes and read-only SQL.
  `test/rating/question-directory-currentness.test.ts` exercises current Access revocation, retirement during final
  preparation, mounted client creation/caption commands, sparse empty continuations, explicit restart, same-input
  operational retry and empty-page Global denial. It also crosses tied captions and a page of releases,
  checks literal and normalized prefixes and restarts after a relabel or retirement. Physical growth for
  the caption range and competing generation writes remains unmeasured.

### Own vote read and withdrawal Cost

- **Touches:** Existing current-question disclosure, current original/terminal Subject identity and native Access,
  plus one account and one vote point read; withdrawal uses the existing account command, one vote row and its
  existing bounded event fanout. Point readback now withholds a concealed Subject just as the inventory does.
- **Bound:** Account/vote primary-key probes and one lifecycle head, plus the single-source identity mapping's
  double collection and original/terminal reference snapshots and Access preparation. Retained vote history is
  never enumerated; nested identity/Access cost remains part of the operation.
- **Growth check:** `test/rating/growth-own-votes.test.ts` owns own-vote read growth; the lifecycle test checks retained
  private read and withdrawal while retired.

### Protected Realm rank read Cost

- **Touches:** Existing Realm and subject observations, prior/generation points and one ordered rank seek; the exact
  lifecycle revision is included in the question read and checked again before serialization.
- **Bound:** Existing `realm_rank_score_idx` limit still bounds candidates; lifecycle state adds no scan, index or
  figure-generation work.
- **Growth check:** `test/rating/growth-realm-rank-source.test.ts` owns rank growth; the lifecycle test checks the
  retired reason even with no current prior rows.

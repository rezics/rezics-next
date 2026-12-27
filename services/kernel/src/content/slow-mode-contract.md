# Admit posts under slow mode

For a refused or delayed Post, inspect the [Board interval and permit](board-slow.ts). Trace the source
transaction before retrying or recovering a reservation.

## Publication slow mode

All opening/reply creation (including drafts) and revisions count; only a current explicit
`moderation:takedown` capability on that board exempts the actual actor, never a role label or authorship.

Existing board-scoped actor HMAC rows transfer their latest timestamp on first use; untouched legacy hashes expire under the seven-day retention sweep.

`PUT /v1/publication-places/{placeId}/slow-mode?kind=discussion|review` requires that moderator capability, bearer and idempotency key, and the closed
body `{ intervalSeconds }` (integer 0–86400; zero disables). It returns the committed setting and the additive
Web policy fields with `canChange` and `exempt` true for its authorized moderator. Replaying the
same key returns its original result without resetting any author's timer. Current account, scope and board
state pass the existing command pipeline on every attempt, including receipt replay.
`GET /v1/publication-places/{placeId}/slow-mode?kind=discussion|review` requires ordinary current board/Realm disclosure before and after reading.
It returns `{ intervalSeconds, retryAt, nextEligibleAt, canChange, exempt, admissionState, retryAfterSeconds }`.
Only the actor sees their retry time. A reading page rechecks admission, exemption, policy and
any fixed interval boundary. If stable, return the final countdown or pending one-second hint.
Otherwise mark advice unavailable. Never expose posting identities.
An early ordinary write returns HTTP 429 `board_slow_mode`, `effect_status=not_applied`, the current
`intervalSeconds`, stable UTC `retryAt` and `Retry-After`. Changing the interval applies it to the last
successful ordinary admission; disabling does not clear that timestamp. Exempt writes do not advance it. A
temporarily unresolved command returns retryable 503 with `effect_status=not_applied`; it is never treated as a
successful admission.

Each posting attempt first runs current authorization and exact receipt lookup. A replay returns its original result
before admission. For a new command, Content reserves a monotonic, command-bound permit on the board home, prepares
one ticket on the target thread home, and releases both checkouts before the thread transaction starts. The
explicit moderator decision uses that command attempt's authoritative T. The thread transaction changes only its
own partition: it writes the thread/post/revision and commits the ticket witness atomically. Finalization reads
that committed revision witness and advances the board actor timestamp only for a committed post. A rollback
cancels the permit without moving the interval. Concurrent work for one board actor is serialized; unresolved
work blocks with explicit retryable unavailability until the registered recovery worker fences the target ticket.
Changing an interval advances the security episode, retiring stale preparations. A live post fence prevents an
interval change from overtaking its commit. No foreign checkout is held with the thread transaction and no
application lock is introduced.

Delegated creation applies this protocol separately to the executor and the author without moderator
exemptions. Both tickets commit with the same revision. An admission failure recovers each outstanding
permit independently. A successful delegated publication during slow mode advances both accounts'
intervals, including for their subsequent direct posts. Each account's keyed activity follows that
account's own erasure path.

A rejected write leaves the key available for a corrected request only after its permit and target ticket
are cancelled. Reusing that permit advances the generation. Activation and ticket claims require the matching
generation and request digest, so a delayed attempt cannot activate or consume a replacement permit.

Receipts remain the replay authority. If transport fails after commit, a retry of the same authorized immutable
command returns the one stored post; it does not issue a new post. Recovery uses the ticket and the exact revision's
`recorded_transaction_id`, never a new command. The posting journey has no separate Web writer, and service
proposals cannot opt out of native admission. Draft creation, first publication, replies and ordinary revisions
all enter this same boundary.
Imports have no native thread/post creation authority: imported authored-field proposals are a separate service
operation, not ordinary board posts. Service authority cannot be selected by caller input or a skip flag;
any future service posting must explicitly enter this same native admission boundary. Edition publication uses
an already published/protected native source and never inserts or publishes a board post. It cannot evade the
source's creation/revision admission, nor does it charge the same source a second time.

The permit keeps only the keyed actor, command digest/key, home routes, generation, interval episode and terminal
state. It stores no body, account ID or idempotency key. The actor HMAC is secret-keyed and is never returned.
Account erasure removes current keyed rows in pages of 25 after fencing pending work.

### Cost posting admission preparation

- The permit and ticket bounds below apply once to direct creation and twice to delegated creation.
  Delegation adds one current grant and a second account's Access evidence. The public reply check
  selects one exact Thread and at most its opening and 32 ancestors by key. The policy and Realm or
  Global lookup use the current place's own home.
- Touches: one preflight authorization/receipt lookup, one fixed board Access explicit check, one board serializable
  reservation, one target-home ticket transaction and one board activation transaction. The legacy hash handoff
  adds at most one actor point read/update/delete. The normal command then uses its existing target-home Access,
  receipt and write path.
- Realm participation costs one `realm:participate` evaluation per posting attempt at the same authoritative
  time as its live `thread:create` or `post:create` check. A fresh opening or reply uses two attempts, one for
  receipt preflight and one for the write. Even at zero interval, admission fences a concurrent policy change.
  An existing receipt ends the request after the first attempt. Each transaction retry requires fresh evidence.
  [Realm participation coverage](../../test/content/realm-participation.test.ts) checks these time identities
  on creation and replay and repeats the opening bound as unrelated Realms, memberships and bans grow.
  Each scale includes completed permits linked to their target tickets, revisions and receipts, plus unrelated
  actors with outstanding reservations on the same board. Every opening repetition checks that actor, permit
  and ticket lookups execute without sequential scans.
- Bound: at most 20 slow-protocol statements over three sequential checkouts, plus the existing bounded Access
  evidence/formula and command executor work; at most one selected actor, one permit and one ticket. The legacy
  handoff may inspect two actor keys. No thread, account, permit-history or board enumeration; indexed blocks are
  logarithmic in unrelated rows. Permit metadata and ticket payloads are fixed-size and contain no body bytes.
- Growth check: hold selected board/actor/command fixed and independently grow
  unrelated actors, threads and permit/receipt history at 256, 1024 and 4096, capturing Access and every pool;
  verify strict physical-prefix plans for empty, denied, stale and replay branches.

### Cost post transaction and finalization

- Direct writes use one ticket. Delegated writes use two tickets, each with the following finalization
  bound and the same native revision witness.
- Touches: the existing single-thread authorization, revision/post writes and command receipt/outbox, plus one
  local ticket update in the same thread-home transaction. Finalization reads that ticket/revision witness, then
  locks and updates one board mode, actor and permit row on a separate board checkout.
- Bound: one target ticket row and one target revision witness; at most six finalization statements after one
  witness query. Thread/post/revision rows remain confined to the command partition. Total query rows are constant
  at fixed command and Access evidence; unrelated board actors, threads, receipts and permits affect indexed blocks
  logarithmically only.
- Growth check: capture post and board pools separately at all three scales,
  including successful, rolled-back and uncertain-commit outcomes; no failed outcome may advance `posted_at`.

### Cost board slow-mode status

- Touches: bearer authentication; the existing before/after Board and Realm disclosure; two policy samples; each
  sample reads one mode row, checks the current and legacy digests for activity and permits, and performs the
  explicit `moderation:takedown` Access check. The final sample supplies the response. Reading pages repeat the
  policy sample after thread, reply, Board, author, action, reaction and watch hydration.
- Bound: four mode/actor/permit Content statements across the two samples, plus the two existing bounded Board and
  Realm disclosures and two explicit Access checks. Check up to two actor rows by primary key. Seek each digest
  separately on `board_slow_permit_one_active_actor_idx` until one matches. Completed history can skew the
  estimates for a combined lookup. Return one boolean. Inspect the physical plan for logarithmic growth.
- Growth check: [`test/content/board-slow-policy-journey.test.ts`](../../test/content/board-slow-policy-journey.test.ts) holds the selected Board and actor fixed while
  completed permits and unrelated active reservations grow independently at 256, 1024 and 4096. It checks stable
  statement counts and response bytes, then inspects the actor primary-key and active-permit physical paths. The
  remaining integrated growth check must also independently grow unrelated Boards, thread homes/posts and Access
  history at those scales, and account for every participating pool, control, preparation, evaluation, runner,
  examined prefix, row, block, parameter copy and serialized byte. Statement/response counts and EXPLAIN names are
  regression aids only; this test does not claim an all-pool physical-work or retained-byte pass.

### Cost setting changes

- Touches: existing `moderation:takedown` resource authorization and one board setting point read/upsert in the
  board command transaction; a changed interval increments one security episode.
- Bound: one selected board row and at most two setting statements, independent of threads, actors and permit
  history. A live in-flight post returns retryable unavailability before changing the setting.
- Growth check: grow unrelated board actors, thread homes and permits while
  keeping the selected setting fixed; verify stale reserved preparations cannot activate after an interval change.

### Cost permit recovery

- Touches: one recovery-index page (at most 25), one permit point read and fence per candidate, one target-home
  ticket/revision witness transaction, and one board finalization or safe cancellation transaction. Checkouts are
  released between homes; a busy target is restored to pending for a later scheduled pass.
- Bound: at most 25 candidates per call and no more than 25 target and 25 board row groups; all pages and SQL
  results are fixed-size. Work is O(page size × indexed point checks), with logarithmic index blocks as unrelated
  permits, threads and revisions grow. An unfenced or ambiguous ticket is never discarded.
- Growth check: capture the registered worker at all three scales, including
  empty, denied, stale, committed-witness, rollback and locked-target branches.

### Cost account erasure and retention

- Touches: one actor-key indexed permit page, sequential recovery/finalization for pending items, one actor-key
  existence probe, one actor page and one mode-fenced delete per selected row. Retention selects a fixed page of
  terminal permits and actors, then deletes each target ticket and board permit in separate checkouts.
- Bound: page size is 25; one invocation examines at most 25 permits and 25 actor rows and deletes at most 25
  tickets/permits. The existing worker caps each scheduled run at 16 pages. No cross-home joins, unbounded sweep or
  unbounded transaction; unrelated rows affect indexed blocks logarithmically.
- Growth check: hold selected account/board/command fixed while unrelated actor,
  thread and retained-history rows grow at 256, 1024 and 4096; assert pages, statements, rows, bytes and all pools.

Focused outcomes are in [`test/content/board-slow.test.ts`](../../test/content/board-slow.test.ts) and
[`test/content/board-slow-partition.test.ts`](../../test/content/board-slow-partition.test.ts). Worker schedule registration is covered in
[`test/content/register.test.ts`](../../test/content/register.test.ts).

# Find a moderation queue and handle a report

Start with the [Staff directory](moderation-directory.ts). For a selected case, confirm current authority
through [report inspection](report-inspection.ts) before returning the evidence.

## Native moderation directory

The Staff directory combines native Board references with Access evidence that covers scheduled authority
transitions and the current credential lifetime. If any required source cannot certify its current frontier, the
directory reports unavailable and the exact queue routes continue to apply their own admission.

The mounted `moderation.directory` operation requires a signed-in account and declares public exposure. Its closed
input accepts `cursor` (opaque, at most 4096 characters), optional exact `realmId` and `limit` (1..20, default 20).
[`moderation-directory-schemas.ts`](moderation-directory-schemas.ts) owns the public schema. [`routes.ts`](routes.ts) mounts it and [`register.ts`](register.ts) installs maintenance
in the existing Content worker. The Web Staff directory uses the installed client for
`GET /v1/me/moderation-directory`.

Ready pages contain only safe labels, native Board/catalogue scope identities, nullable safe Realm parents, supported
queues and closed open advice. Board queues are reports, appeals and resolved; independent Global catalogue authority
admits reports and resolved, never appeals or a parent. The scope identity supplies the existing exact Board or catalogue
queue destination. Counts, reporters, evidence and case payloads are absent. Queue cursors and exact report-ID inspection
remain independent. Unknown and concealed exact reads share 404 through their existing owning routes.

### Candidate coverage source contract

[`moderation-directory-projection.ts`](moderation-directory-projection.ts) owns the candidate-reference inventory. Installation sets up
live Board registration under the source writer lock and captures the finite maximum `(route,board_id)` key. The existing
worker resumes a committed exclusive baseline cursor in pages of 64 native rows. Complete is set only after exhausting
the cut. The [native startup service and scheduled worker](moderation-directory-work.ts) share this cursor.
Startup and each UTC minute allow up to 16 pages apiece. Shutdown finishes the current startup page. The
scheduled step records whether more pages remain and retries a failed page from the committed cursor.
New registration, parent changes, rename, replacement and deletion update references and increment generation
in the same native Content transaction. The existing registered Board-created event performs an idempotent exact current
source projection. Duplicate delivery does not advance generation; process memory owns no baseline progress. A missing
installation returns unavailable; an incomplete installation returns preparing, with neither items nor continuation.
This installation covers the native Content storage source. The mounted composition binds that coverage to the
current partition topology and Realm visibility epoch.

`readModerationAccessCandidates` supplies the Access frontier. It uses bounded current actor/principal operands,
direct and role grant keysets, and denial frontiers for report, Board and Realm read actions. Direct Board grants
work independently of Realm membership. Current organization and Realm subject operands enter through Access. Global
moderators traverse the Content inventory after current Global admission; other grants supply a bounded candidate
keyset. Exact native Access still authorizes each queue and parent disclosure.

### Assembly and final disclosure

The [mounted readers](../http/moderation-directory-composition.ts) observe partition coverage and the
[Realm visibility epoch](../community/realm-visibility-epoch.ts) together. They release that snapshot
before each [Access candidate read](../access/moderation-access-candidates.ts) and repeat the observation
on a fresh snapshot after a successful read. Both observations must agree.
The directory epoch binds that pair to the Access frontier for the full range, including absent grants.
Content checks its own inventory generation separately. Without a complete initial proof the directory
cannot return a ready page.

The first unfiltered page reserves one slot for catalogue. A sparse page advances past examined references
without refilling denied rows. Cursors bind the actor, client, credential digest, authentication epoch,
requested principal, scopes, filters, limit, generation, authority epoch and source mode. The exclusive
horizon is the earliest of three minutes from page start, the incoming cursor horizon and every Access
expiry, including scheduled transitions and bearer expiry. A continuation against a changed epoch or
at or after its horizon returns `stale` with no items or continuation. Each retained scope must
reproduce its original disclosure witness.
The opaque page source carries no grants or raw frontier. Requests never repair source or grant history.

### Late Board revocation for point and page reads

Thread and post heads retain their original source fingerprint across reaction enrichment.
The final check validates that exact source, including its current Board and Realm authority; a different head cannot
validate bytes selected earlier. Thread post pages retain each selected post and the containing opening in the same
way. A changed reply is omitted without refilling or moving the bounded selection frontier. Counts and their oldest
source watermark describe only the final disclosed entries. A concealed containing Board or opening returns `404`.
Subject discussions and author activity retain their native final disclosure and context assembly.

To exercise late revocation, pause after the initial Board and Access checks with `disclosureBarrier`
or after page enrichment with `pageDisclosureBarrier`. Release the connection before pausing. Neither
timing barrier belongs in production.

Content page snapshots and reaction enrichment use deadline-bound checkouts; uncertain native reads discard their connection, and a checkout arriving after expiry dispatches no SQL.
Author and Subject page handlers accept the limit as a decimal-digit query string (1 through 20) and convert it for internal paging, so a mismatched continuation stays `400` instead of a missing route. A bound Subject discussion cursor is checked against place, kind and viewer before disclosure.
Selected reading references validate each Board’s own routed identity. Current thread-to-Board membership supplies
placement authority; the Board and thread need not share a native home. Subject discussion cards keep the Subject
key and confirm it on the disclosed thread; they do not treat the Board id as a Subject place.
Subject discussion selection and final confirmation each prepare fresh Subject access before opening the
Subject snapshot. That snapshot reads the current reference, partition state, redirect and visible label for
the same identity. This keeps a slow page from depending on expired selection evidence. A changed label,
head or position still prevents the original context from being returned.
Check anonymous takedown and protected read-grant revocation after selection. Include heads, exact revisions,
Subject discussions, author activity, each Board order, thread posts and first and continuing pages.
Authentication of a suspended bearer fails with 401 or 403 before naming a thread. Use an authenticated
or eligible anonymous reader to verify concealment with 404.

JWT dates and request deadlines use wall time. The Kernel clock drives ranking. Each HTTP request starts with
its own deadline. An inner `deadlineFor` can inherit but never extend that deadline. Preserve the Community
`deadlineNow` binding when composing Content.

### Cost native directory assembly

**Touches** include HTTP authentication and admission, initial and final installation reads and three
authority reads with limit one. They run at opening, after selection and after final disclosure. Inventory
mode adds one Content range with its coverage check. Grants mode adds one bounded candidate page through
the same mounted reader. Charge every snapshot, checkout, transaction control, time sample, Access
preparation and evaluation, including account checks, per-operand grant keysets and denial frontiers.
Include nested reads, retained bodies, copies, cursor encryption and response encoding.

**Bound** the first pass to 20 raw references and one possible catalogue check. Repeat the
[exact observation](moderation-directory-source.ts) for at most 20 selected scopes. Each successful
observation checks the partition and evaluates `moderation:read_reports` on the exact place or Global
Context in its own resource snapshot. A publication also reads its discussion policy twice. For a Realm
publication, charge two [`readRealm`](../community/realm-read.ts) calls with their Access and presentation work.
Global scopes validate the Global Context. Inventory seeks by `(route,board_id)` or
`(realm_id,route,board_id)`. Each of at most 20 results carries up to three queues, 128-character IDs
and two labels of at most 1024 characters. The source and cursor allow 256 and 4096 characters respectively.

**Growth check**

Independently grow populations to 256/1024/4096 for Boards, grants, actor candidates,
memberships and repair backlog. Measure authentication and every nested reader and callback.
The focused journey includes mounted native cursor retirement after Realm concealment or exact grant revocation.
The separate Staff Board discovery host test covers the Web receiver.

### Cost native reference maintenance

Touches: one installation row lock/read, one original source primary-key range of at most 64 references, up to 64 indexed
receiving writes, one cursor/generation write and transaction controls. Live registration performs one installation lock,
one reference upsert/delete and one generation write. Registered event delivery uses one exact current Board probe and
one idempotent reference insert. No grant, membership or report body is copied, and no new runner is registered.

Bound: 64 source and receiving rows per durable step, 16 steps per scheduled turn, constant installation state and a
stable minute schedule. Restart resumes the committed cursor; full final pages may require an extra empty step. The
single installation writer serializes bootstrap and live registration; contention and actual runner operations must be
charged independently of read operations.

Growth check: repeat deliveries across restarts to check replay. Separately measure the actual runner
against independent source and backlog populations of 256, 1,024 and 4,096.

## Native community reports

`ReportTarget` and the existing `createReport`, `readReport`, `listTargetReports`,
`listSelectedTargetReports` and `listCatalogueReports` accept `realm`.
`POST /v1/reports` retains its existing reason/evidence, proof, rate, receipt and error contracts.
`GET /v1/realms/{realmId}/reports` uses the current
workbench report page DTO and selection/cursor contract. Catalogue selection uses a kind-leading index. Realm, subject and account targets share the existing Global queue, projection effect and fixed 50-candidate budget.

A community queue candidate requires current `moderation:read_reports` authority and ordinary native
Realm readership. Access applies its Global reach rule for moderation. Realm readership checks the current Realm head, lifecycle and protected-reader ban. Preparation and
final disclosure use released snapshots, including a second native read after command authority
preparation, before receipt lookup. Missing and concealed targets produce the same 404.

Report-list selectors remain scalar query fields; reject repeated selector keys from the
raw HTTP URL before framework-coerced values reach selection or cursor evaluation.

A submitted report stores its exact native head/lifecycle witness with the original target and
submitted evidence. This witness is immutable and internal: it never becomes target readership.
A reporter can retain their submitted record and dismissed outcome after loss of target access;
only current `targetAvailability` changes. Reporter-link minimization continues through the
registered reporter locator and existing account-erasure participant. Projection replay is safe
between the independently committed target and catalogue homes. No new relay or cleanup job is
introduced; both existing registered effects accept the new event union.

`dismissReport` uses current exact `moderation:takedown` authority and native readership before
every receipt lookup. Disposition records review. Resource removal remains the existing Community lifecycle command with its separate role,
head and lifecycle-version contract. Media reporting, native action orchestration, retained case
decision history and current target labels/viewer actions remain continuation work. Web owns the
existing workbench/form and reader; Content must still review that consumer on phone/desktop and
exercise recovery with Web after the complete journey lands. HTTP delivery alone does not close
that experience gap.

### Cost community target witness

- Touches: `communityReportTargetFacts` reads the Realm identity and exact head revision in one statement with two unique keys.
- Bound: one statement, at most two physical table tuples plus the fixed materialized identity
  and projection nodes; each witness is below 1 KiB (UUIDs, enums and 19-digit lifecycle versions).
  Missing heads still pay every attempted point seek; a denial never refunds examined work.
- Growth check: the focused native outcome suite exercises empty, denied and replay branches;
  measure physical prefixes independently at 256/1024/4096.

### Cost community report creation

- Touches: existing command admission, receipt, insert and event work, plus an initial witness
  snapshot; native read eligibility before and after report authority preparation; target witness
  validation in the existing authority callback and anonymous proof callback when invoked.
- Bound: let F be the witness bound above and A(action) the installed Access preparation/formula
  work for that exact action/actor. Each native read uses A(kind:read), one snapshot (BEGIN,
  partition point, COMMIT), and F. Realm eligibility adds a binding read during preparation,
  Realm/head and binding reads during verification, and at most two current-ban keys. These
  terms come from [`community/eligibility-access-work.ts`](../community/eligibility-access-work.ts); they are added to, never substituted for,
  Access actor/grant work. Creation has at most three native reads (including anonymous initial
  disclosure), one initial witness snapshot per disclosure and two authority witness probes.
  Submitted evidence stays at 4096 characters; the stored witness has a 16 KiB schema ceiling.
- Growth check: native outcome coverage is [`test/content/report-community-http.test.ts`](../../test/content/report-community-http.test.ts); full
  actor/grant, authority callback and participating-pool growth ceilings require Performance review
  and the continuation's independently seeded scales before any cost acceptance claim.

### Cost community report inspection and retained outcome

- Touches: exact report reference/private-record reads and the existing self-account checks, or
  current per-target report authority with native read eligibility. Target and catalogue pages
  select L+1 references, hydrate at most L, recheck each candidate and recheck page authority.
- Bound: point reads add the native read terms above without target history. Pages keep L<=100
  per target and L<=50 for catalogue, with no refill. Native target inspection occurs at most four
  times per selected candidate and twice for page scope; source reads and eligibility never scan
  unrelated reports. A kind-selected catalogue page uses `(route,target_kind,created_at,report_id)`;
  all-kind pages keep the existing time-leading index. Retained reporter output contains only the
  submitted record, outcome and availability, with the existing 4096-character evidence bound.
  Board history retains its existing 12+12H statement and 5+B+9H row derivation, B<=101; this slice
  does not reuse those ceilings for new target history or claim new history support.
- Growth check: native receipts, dismissal, replay, private outcome retention and protected Realm
  concealment are covered by `test/content/report-community-http.test.ts`. Grow candidate,
  report and retained-outcome populations independently and inspect the physical plans.

### Cost community report dismissal

- Touches: one source reference; native read preparation; existing exact target authority and
  current witness validation; existing report-home receipt/resolution/event and recipient notice.
- Bound: one native eligibility preparation/verification and F in addition to existing
  `dismissReport` Access, report and notice terms. The command never writes a container or another
  partition. A same-key replay repeats current authority and eligibility before returning its
  retained receipt. A distinct dismissal on a resolved report keeps the existing conflict.
- Growth check: focused native dismissal/revoked-replay coverage is in
  `test/content/report-community-http.test.ts`; cross-home notice and history-scale budgets await
  the continuation's Performance-reviewed three-scale suite.

### Cost exact moderator report inspection

- Touches: one exact report reference lookup, parent `moderation:read_reports` authorization, one private report
  lookup, a final reference lookup and parent authorization recheck. The composed inspection adds one selected
  revision point lookup and its existing native disclosure reader when a post revision is recorded, one current
  target-facts point lookup, then either one Board read or the selected Thread, containing Board and optional Post
  point reads, and one current `moderation:takedown` advice check. Report and target writers are not invoked by this
  read.
- Bound: an ordinary inspection selects one indexed report ID and at most one indexed revision ID. It reads no queue page,
  report history, revision range or target-ID substitute. Existing native readers bound body, label, actor and nested
  disclosure work; withheld/unavailable results retain no current target value or destination. Evidence remains
  capped at 4096 characters. Parent, advice and source checks remain subject to their existing finite Access,
  Accounts, Realm and pool bounds.
- Growth check: [`test/content/report-inspection-journey.test.ts`](../../test/content/report-inspection-journey.test.ts) exercises a report beyond the first queue page,
  current viewer advice, reporter compatibility, denial and unknown-ID concealment. Measure independent
  report, revision, authority, nested-disclosure and serialized-byte growth at 256/1024/4096.

### Report assignments, priority and internal notes

Moderators use `POST /v1/reports/{id}:triage` with an idempotency key, the observed triage revision (zero
before the first change) and one command. The writer requires exact report inspection plus the same current
target authority as dismissal. A report lock serializes each new revision with dismissal, withdrawal and
resolution. A stale revision, a closed report or an invalid ownership transition returns a conflict. Review
and resolution permissions remain independent of assignment.

Claim an unassigned report, release your own, or offer it to another active account. An offer keeps the owner
in place until the named recipient claims through their own authorized session. The owner can cancel. Any
authorized moderator can mark priority or add a private note up to 1,000 characters. Only exact inspection
includes the ten newest notes. The closed reporter projection excludes collaboration data. Staff commands
emit only the report ID and revision and store notes in the report partition.

A moderator page reads one indexed triage head per private case. The optional `triage` selector (urgent, mine
or unassigned) applies inside the bounded candidate window and binds the cursor. Sparse windows can continue.
The assignment relay reads at most two adjacent revisions, writes a versioned locator per affected account
and retires current locators on closure. Delivery order and replay cannot restore earlier assignments.
`GET /v1/me/moderation-tasks` reads up to 20 account-local references plus one lookahead, or a single explicit
`reportId` for lookup. Until projection catches up a task may be missing. Each result rechecks native report
authority and any disclosed publication place. Pending assignments and offers must match the viewer in the
live report. Each locator page uses a credential-bound cursor and never scans to refill missing entries.

[Account erasure](erasure-contract.md#account-erasure) removes both active and retired task locators for the
account. A deleted resolver leaves the outcome, resolution time and decision intact. An immutable
dismissal may lose its resolver only against that resolver's committed account deletion. Each affected
triage revision retains its sequence, time and priority. Erasing the author clears their note and actor
together. Inspection rechecks the selected notes after hydration because this can leave the revision
unchanged. Notes written by other reviewers keep their original attribution.

Erasing an invitee cancels the offer and preserves the assignee. Erasing the assignee releases their
case and cancels any unaccepted offer. The [invitation retirement](account-erasure-report-staff-invite.sql)
commits in the invitee's partition before the source is cleared. Its version prevents an old delivery
from restoring a cancelled task. A later accepted handoff keeps the new owner and the newer locator.
[The replay scenario](../../test/content/account-erasure-reactions.test.ts) covers both directions and
a dismissed case.

### Related moderation cases

An exact moderator inspection accepts `GET /v1/reports/{id}?includeRelatedCases=true`. Ordinary inspection and
reporter receipts omit related cases. Current target readability and
`moderation:read_reports` authority are checked before the target index scan and again after the case reads.
One exact target index scan selects at most ten other cases in newest-first order. Each candidate must match its
native report route, target kind, target ID and creation timestamp. A missing candidate is skipped without refill.
The response contains each case's ID, timestamps and independent native outcome, including `withdrawn`.
The selected report is checked again before the result is returned. Each case is inspected and resolved independently.

Post and Thread takedown accept an optional `expectedRevisionId` alongside the reason. A review action sends the
displayed current Post revision or the Thread's displayed opening Post revision. A different current head, an erased
target or an existing takedown returns 412 and requires fresh inspection. Current moderation authority still precedes
receipt lookup. A matching committed receipt replays unchanged after authorized access; a fresh attempt locks the
selected native Post and, for a Thread, the Thread itself before mutation. The same bounded point check runs before
opening a Realm discovery fence, then again in the applying transaction to catch changes after preparation. No reports,
replies or historical revision rows are scanned. Thread and Post takedown without an expected revision still checks the current target and authority.

## Automated moderation signals

[Publication frequency review](publication-frequency.md) defines the Board-scoped detector, native authority, and retention.

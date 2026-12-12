# Can a workshop skip the encyclopedia and a novelist skip the forum?

This study describes revision `b036a26712fefa1a356dba411999103b184a6ce6`. Its prototypes measured the
trade-offs at that revision. For the current product, start with [How REZICS works](../README.md).
The [Realm setup](../../services/kernel/src/community/README.md#realm-setup-and-settings) and
[original Book](../../apps/web/src/studio/manuscript-workspace.md) guides describe the two independent
journeys. [Manuscript commands](../../services/kernel/src/content/manuscript.md) and
[release and disclosure](../../services/kernel/src/content/hosted-chapters.md) define the contracts.
[First public scope](../scope.md) tracks which capabilities open at launch.

**Change two product boundaries first.** Let people start a community without selecting an encyclopedia
view. Let authors save and publish an original book without creating a discussion. Keep adoption of a
shared entry and reuse of a real Post as explicit actions. Both actions have consequences for permission,
withdrawal and history that ordinary community setup and original writing should never trigger.

The [earlier study](unified-platform-architecture-codex.md) established some useful rules for references
and revocation. It did too little to test the cost of the existing design. Stable identity alone gives
no reason to make every manuscript a Post or every community a catalogue editor.

## Start with four independent journeys

A public feed and a private workshop are separate ways into the [social product](../README.md#posts-and-communities).
Giving both the same entry requirements would have ruled out one of the users in this study.

| Someone wants to… | Who decides | What can be absent | When another activity becomes necessary |
| --- | --- | --- | --- |
| Post a thought and follow a writer | Social owns the post, audience and follow. A feed selects from eligible posts. | Any group, encyclopedia or book | A reference needs the target owner when it reveals protected information. |
| Run a workshop and moderate replies | Community decides membership and policy. Discussion owns threads, replies and return addresses. | An editorial Context, entries and reading activity | Choosing a catalogue view or adopting an entry needs editorial access. |
| Correct a credit used by two groups | The encyclopedia owns identity, evidence, revisions and editorial selection. | Membership in a group or ownership of a book | A group's adoption determines what appears in that group. |
| Publish an original chapter and resume a translation | Publishing owns exact releases. Library owns the private position. | A discussion, voting, ranking or an adopted entry | Reusing a Post requires its source rights. Linking a book to discovery requires its catalogue identity. |

Use one modular application as the starting point. Give these activities explicit records and operations.
Share sign-in, document primitives and durable command handling where their rules match. Keep stable
references between activities. A product being optional means it need not authorize an unrelated action.
Separate processes would add delivery and recovery duties. They do not remove compulsory references.

## 1. Open a workshop before enabling catalogue features

**At the studied revision.** A plain discussion can omit Subjects. Creating its home still requires a readable Context,
the editorial selection used to present facts. The [setup form](../../apps/web/src/community/realm-setup-form.tsx#L268)
blocks submission without it. The [creation command](../../services/kernel/src/community/realm.ts#L248)
checks both the platform creation grant and Context access. It writes the choice on the Realm and its
revision, installs posting policies and [creates a Characters category](../../services/kernel/src/community/realm-category-identity.ts#L14).
A poetry workshop with zero adopted entries pays all of those obligations. This follows the current
[Content goal](../goals/content.md#done-when).

**Proposed change.** Create the Realm with its name, visibility, governance and discussion policies.
Let an organizer enable catalogue presentation later. Store an explicit selection with its own versioned
state and derive the public view from the authorized current selection. An unset choice and a choice
that became unreadable must stay distinguishable. Never replace a denied selection with Global.
Treat the platform root used to authorize creation separately from the Global editorial selection.

A UI default still needs the editorial decision. A probe of the pinned command with
fake access and storage rejected a missing choice and denied an explicit default when Context access
failed. An experimental branch omitted only the editorial requirement and category initialization for
an unconfigured workshop. It still denied a missing creation grant, a malformed choice and a denied
explicit selection. This tests command control flow. The current API and schema still require the value.

**Cost and stop condition.** Change setup, the wire contract, identity and revision constraints,
restoration, address and discovery reads, and [Home consistency checks](../../services/kernel/src/community/realm-home.ts#L249)
together. A nullable column alone weakens the existing head constraint. An empty Characters category can
already have followers. Preserve its stable address and subscription behavior, or keep the category until
the owner decides how an empty category should behave. With editorial reads disabled, create a protected
workshop, admit a writer, moderate a reply, remove membership and reopen the saved link. Then enable a
shared entry, revoke its source and detach just one adoption. Reject any leaked label, stale reply,
changed second group or broken recovery.

**Separate correctness risk at the studied revision.** The [ban result](../../services/kernel/src/community/membership.ts#L915)
supplies a publication transaction but omits the Realm ID expected by the
[release callback](../../services/kernel/src/access/membership-work.ts#L246). Passing that value to the
[follow cleanup guard](../../services/kernel/src/library/follows.ts#L109) failed in a pinned function probe.
A valid target passed the guard. Reproduce through the actual worker before attributing an incident.
Test deriving the target from the verified reservation, preserving transaction evidence and removing
only the implied follow. A ban's immediate access denial is a separate decision.

## 2. Write a book without manufacturing a conversation

**At the studied revision.** Composing locally is independent. For a server-backed draft, [Studio](../../apps/web/src/studio/account-port.ts#L219)
starts a draft discussion with an opening Post. Even in Global it needs a discussion policy.
A private draft does not make the author a group member or the chapter public. The
[chapter target](../../services/kernel/src/content/hosted-chapters.md#authoring-and-release) includes a thread, Post,
revision and digest. Preparing a public book also requires a public catalogue opening.

In one signed-in rich-text save, Studio [checked the head](../../apps/web/src/studio/post-document-read.ts#L65),
submitted the revision, then checked again. Each check read a Post and a Thread. Both handlers loaded viewer
reaction and totals. In the pinned functions with simulated I/O this meant **eight reaction queries**.
Failure at query 1 or 4 prevented the write. Failure at 8 left the writer uncertain after the simulated
commit. Same-key retry confirmed a single revision. This is one path with injected failures.

**Proposed change.** Let Publishing create an original catalogue and chapter from an immutable document
revision. Each occurrence pins the source kind, identity, revision and digest. Reusing a real Post adds
its thread identity and keeps its source's current restrictions, evidence and consent. One document
format can serve both. Original writing loses the forced discussion, posting interval, ranking and vote
reads. Reused content keeps the obligations its author chose.

A sequential prototype created two releases, replayed the second submission and resumed the saved
paragraph in the first release with zero forum calls. Two placements referenced the same private Post. Revoking its
grant withheld both. A later forum outage left the original chapter readable. Withdrawal of the original
catalogue still stopped access. This model covers selected reading and activation decisions. Direct
publication of references, public indexing and current eligibility remain separate in REZICS.

**Cost and stop condition.** Publishing must own author grants, moderation, takedowns, media, history,
erasure and recovery for original sources. Change the inventory, editor, attachment, release, discovery
and Library address together. Preserve exact return after a correction. Compare with a smaller alternative
that reads an authorized title and revision without loading reactions. That alternative fixes the save
dependency while retaining discussion admission. Prefer it if every original manuscript intentionally
inherits forum publication policy. Reject a new source kind if it weakens appeals or lets a revoked
source survive through another placement.

## 3. Test the transaction boundary separately

One writer per [logical partition](../architecture.md#data-access) is a consequential infrastructure
choice. Two logical homes can share a writable PostgreSQL database. The bootstrap layout alone cannot
establish production placement.

**Posting.** One fresh, nonexempt reply with distinct workshop and thread homes traverses five write
transactions in the [posting protocol](../../services/kernel/src/content/board-slow.ts#L793). Reserve
the workshop permit, prepare the thread ticket, activate the permit, commit the reply with its witness
and finalize the timer. This count excludes retries, reads and projections.

A disposable PostgreSQL alternative kept two writes on success. Reserve the attempt, then consume it
with the reply while locking both homes in a fixed order. Keep the thread's receipt and event position.
A concurrent interval change waited, an interrupted attempt stayed pending, a reclaimed generation
rejected its predecessor, and moved homes blocked stale work. The candidate removes the thread ticket and
post-commit reconciliation in this model. Pending visibility, policy versions, exact retry, expiry and erasure still
cost work. A mixed-writer model admitted two replies in two of four orderings when the new writer
ignored the old permit. Opening, reply and revision writers must agree before any removal.

**Membership.** For a fresh self-join the [workflow](../../services/auth/src/membership-workflows.ts#L128)
reserves an account slot, publishes in the Realm and finalizes the account hold. Acceptance and follow
delivery are additional steps. A single-transaction prototype handled contention for the last slot,
rollback, a lost response, deletion, a ban and delayed removal after rejoining. Separate unprotected
checks allowed a late join. The prototype omitted distinct account and Realm event histories, current
grant machinery and delayed follow delivery. Keep the current membership protocol until those duties
are priced and traced through a restart.

Test the posting exception first, only if both homes can be guaranteed to remain on one writer. If they
must continue independently after separation, keep the routed protocol. Supporting two paths indefinitely
would add another coordination problem. Removing all routing would also affect receipt scope, session
positions and event consumers. In a sample of nineteen tables with location keys, four served
the two handoffs. Removing all four still leaves fifteen domain or infrastructure keys to revisit.

## Smaller changes with independent evidence

| Decision | Evidence at the pin | What must survive |
| --- | --- | --- |
| Keep shared catalogue editing, narrow the graph's role | A character birthday belongs to one of 40 bundled types. It is a scalar outside graph traversal. A typed month/day alternative agreed with current validation on 10,000 fixed-width pairs. | A separate table still needs evidence, correction history and local choice. |
| Share the local choice in [Semantic](../../services/kernel/src/semantic/slots.ts#L221) | A local extraction preserved all 48 calls across 24 fixtures and two readers. Filtering deprecated display rows to derive effective facts failed 4 of 24 cases. | Editors can see rejected history. Effective reads must preserve unresolved and contention outcomes. |
| Keep the paragraph position in [Library](../../services/kernel/src/library/hosted-reading.ts#L347) | Removing it from the Content adapter round trip preserved downstream calls and reconstructed results in 24 paired cases. | Move stored-offset validation to Library. Retain language, release, digest and access checks. |
| Separate writable votes from [arrow presentation](../../packages/ui/src/components/reactions.tsx#L22) | A simulated extra choice changed server admission, Home advice and the picker differently. | Share the writable vocabulary. Keep explicit presentation, target authority, retry and historical clearing. |
| Keep the two Realm claim adapters for now | Removing forwarding preserved eleven function comparisons but changed test interception and concealed a type mismatch. | Removing these wrappers saved no required policy edit in the sampled repair. |

## What the comparison can establish

Four independent conversations received the same product slice. One chose freely. The others explored
typed product records, autonomous applications and a shared extensible kernel. Four fresh maintainers
each made two independent changes against frozen snapshots. Each design passed 18 baseline histories
(661 operations), 80 interval histories and 129 public posting histories, including the baseline on each
patch. The simplified interval exercise counts posts while disabled and models a founder exemption.
The actual product checks explicit moderator authority. These tests compare change isolation only.

No patch changed encyclopedia or reading behavior. The shared model reused its audience and post read
but widened a common link field to carry time. Separate stores needed extra ID and read routing. With
one returned post and 400 unrelated records, the shared model visited 402 entries. A public-key index
brought that to one at the cost of maintaining the index. All versions still visited all 101 public
posts when 100 came from an unfollowed writer. This measures prototype iteration only.

The repository check sampled 3,000 non-merge commits and retained 118 distinct, small Web changes after
filtering. Module crossings appeared in 28 of 51 social changes, 20 of 36 catalogue changes and 6 of 33
book changes. Two commits belong to two cohorts. The [module manifest](../architecture/modules.json)
assigns detail presentation to Web Search. A shared edit there can be a page composition change with
no change to search behavior. Counts locate questions. They cannot establish redesign savings.

The trials did not establish full parity or the cost of a complete replacement. The highest-value next evidence
is a working community with no editorial selection and one original book with a deliberately reused
Post. Run both with their optional dependencies disabled, then revoke a real dependency and check the
same saved links. A design earns adoption when it removes the unwanted requirement while preserving
the rights, history and recovery users rely on.

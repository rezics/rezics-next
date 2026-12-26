# How much of REZICS needs to agree at once?

Open architecture research for the [module owners](../architecture.md#modules-and-boundaries).
The [product guide](../README.md) illustrates three independent ways into REZICS. The question here is
which of those activities should be able to continue when another part is busy, disconnected or changing.

Keep the shared graph for identity and evidence. Give communities control of their
own conversations, publishers control of editions, and readers control of private activity. For each operation,
identify the facts that must be true together when it takes effect. Keep the other dependencies out of that
decision. Start with the existing modular application and routed owners. The experiments do not justify a
new service per feature, a compulsory global writer, or a transaction spanning every user of a Subject.

## Start with three independent operations

| A person wants to… | Required decision | Work that can stay independent |
| --- | --- | --- |
| Reply in a writing workshop | Check the place, current participation and moderation, the parent and the exact submitted content. Commit the revision and retry outcome. | The workshop needs no encyclopedia adoption. Distribution, notices and voting totals can have their own progress. |
| Correct a cited credit before any community exists | Check the editorial authority, current version, support and reviewed selection. Keep authorship and the original evidence reference. | A community following the head can resolve its new value on read. An explicit local choice keeps its own revision. |
| Resume a novel | Check the reader, chosen edition, published chapter and exact saved address against current access. | The community's preferred edition, a discussion of the work and its rating cannot move a bookmark. |

The distinction is visible in the existing system. At the reviewed source revision
`32c29d0557f3ac75f17fdf0da5ec75ece42cec57`, the [Web composer](../../apps/web/src/threads/review-policy.ts)
admits a discussion with no Subject. A review must identify exactly one Subject in the
[Content command](../../services/kernel/src/content/commands.ts). The Web policy probe returned true,
false and true for an untargeted discussion, untargeted review and targeted review respectively.
This establishes a composer rule. It does not demonstrate full community availability during an outage.

A discussion has several participants with different responsibilities. The Realm sets membership and
moderation policy. Content resolves the thread and the exact reply a reader requested. A feed can bring
the reader there, but its ranking does not decide which reply the address means. Reactions can change
without rewriting the conversation. A group can run all of these activities indefinitely with an empty
catalogue. The same forum mechanics should also work outside a Realm where different rules apply.

## Three ways to connect independent activities

1. **A navigational link** names a destination. A writer can discuss an ending without a catalogue
   entry and later link to one. The destination checks visibility when opened. If a title, excerpt or the
   association itself is confidential, the post needs permission to disclose it.
2. **A citation** names the exact assertion or release used. A later correction can change the current
   character page while a reply still cites the earlier revision, subject to current access. Keep the
   locator distinct from the authority to disclose the material. An ordinary external URL alone cannot
   act as a revocable managed source. An [imported source restriction](../../services/kernel/src/content/source-fence-governance-routes.ts)
   identifies the provider, external ID and field group. Removing a Realm adoption changes a different relationship.
3. **An intentional publication** creates a public record from explicitly selected material. Authorize
   the chosen revision and its dependencies together. Never infer publication from a bookmark, a follow,
   an adoption or a draft. Keep prose independent of a removable citation only if the remaining prose is
   itself permitted. An inseparable protected excerpt must be withheld with its dependent content.

These are meanings of references in existing operations. They do not require another registry or a
new universal storage format.

## What the blind designs agreed on and where they differed

Three independent designs started with product behavior only. Two received the same open question.
The third minimized required infrastructure. A separate examiner froze eleven adversarial histories.
The reviewer compared anonymous submissions before receiving any description of the incumbent.
All three favored a shared transactional store with typed owners. All used small local SQLite models.
Their convergence is weak evidence about physical topology because they shared the same modeling tool
and none exercised the deployed workload.

| Alternative | What it established in the model | Limit on the conclusion |
| --- | --- | --- |
| Shared facts with community selections by reference | With 50,000 additional followers, a correction changed three logical rows. A comparison materializing each following choice changed 50,001. | An indexed read still paid for intervening ineligible matches. Direct selection alone does not bound exact search. |
| A common commit order for protected publication | An acknowledged reply and receipt survived a process exit. A stale snapshot could still read a withdrawn quote. Purging two saved copies left four unsafe orders out of 24. Resolving current IDs at handoff left zero in that fixture. | This covers a small set of interleavings, without network delivery or replica failure. |
| A single program with one local writer | Simple vote recovery preserved the newer choice after an old retry. An open chapter write blocked an unrelated private save. Splitting the stores let the save proceed. | A shared permission dependency still needed coordination. A SQLite writer lock is not a general limit on relational concurrency. |

The blind reviewer preferred the second design and kept one feature of the third. An author can post
a review without having saved a reading position. The [existing data access contract](../architecture.md#data-access) permits
single-partition commands and bounded keyed reads. None of these models gives permission to assume that
several separately routed observations form one atomic snapshot. Keep that distinction in the implementation.

## Counterexamples that change the design

### Two successful checks can describe an impossible state

Suppose a community accepts a post and a source permits quoting. Check the community while the source
is closed. Close the community, then open the source. Checking the source now gives two positive answers,
although there was no point when both were true. Checking each boolean twice also fails if each permission
is removed and restored between observations.

A finite model used four initial permission pairs. It read A, B, A, B and then attempted release.
In each of the four gaps it allowed no change, A, B, AA, AB, BA or BB, with each letter toggling the
corresponding permission. In 4 × 7⁴ = 9,604 histories, checking each boolean once admitted 74 cases with
no joint permission. Checking each twice admitted four. Requiring equal monotone revisions on the two
reads of each permission reduced that count to zero. In 42 histories those revisions matched yet a
permission had changed by the effect. These counts cover the specified synthetic histories. They cannot predict incident rates.

For a protected write, specify the decision that orders it against revocation. For delivery, specify the
last point at which the system can still stop the bytes. An implementation could use one local transaction
or a narrowly scoped agreement among the relevant owners. If it cannot establish that decision, withhold the
dependent operation. Recompute when the observed basis changes. Holding every changed result forever would
pass a safety-only test and fail the user.

### A community without a wiki

A separate verifier tested a community that adopted zero catalogue entries. It could serve a local
thread and accept a moderated reply in all 16 modeled scenarios while cut off from the evidence owner.
Loss of the local authority blocked those operations. Membership withdrawal stopped previously staged
work, including after restart. This assumes the local decision and its required records are available.
It does not establish physical isolation in the running product.

The same verifier staged a quotation, isolated the sender, attempted promotion, corrected an inherited
credit, withdrew an old source and made a new search match eligible. It varied four strategies, two
pause points and whether an independent gate blocked the old sender. With an unguarded mirror and no
gate, each pause case released the withdrawn quote five times and returned two falsely complete search
answers. A mirror with durable rights could serve during isolation by delaying conflicting changes.
A live authority could instead withhold dependent responses. Retrying old work after repair converged
in these cases but could never undo a disclosure.

The decision is local to the dependency. A thread that never used the quote can proceed. For a protected
quotation, an acknowledged withdrawal has to exclude later release by a stale sender. If exact search
must include new grants, checking just the old matches cannot establish completeness. Updating an index
and checking its audience answer different questions.

### A review without a bookmark

An independent SQLite model published the same explicitly authored review of one edition and section
across four histories. The reader either had no save, had an unchanged save, or moved to another position
on a second device in two different ways. With Library offline, all four submissions produced one identical
public result and no Library reads. A fresh interpreter replayed the command after the reply was lost.
Requiring the private version blocked all four. Explicit export of a private note instead required consent
bound to the preview, revision and destination. This test did not certify a post as proof of reading.

For an excerpt requiring both permission to post and permission to quote, the verifier compared 640
schedules per strategy. Reusing two prior decisions gave 49 incorrect accepts. Rechecking only the posting
decision gave 34. Holding both decisions through commit in the model produced none. The shared lock in this
test does not establish a distributed protocol. Rejection followed by regrant is an explicit policy question.
Do not silently change command replay behavior based on this fixture.

## What to keep separate inside REZICS

- **Membership, adoption and editorial choice.** A [Realm follow](../../services/kernel/src/community/README.md#realm-participation-and-following)
  does not establish membership. A [publication](../../services/kernel/src/community/README.md#related-realms-and-subject-discussion-sources)
  does not transfer editorial authority. A [Context](../catalogue/context.md#realm-context) selects what to show.
  Preserve those distinctions when the community, language or user changes.
- **Effective selection and editorial history.** A probe of [two Semantic read paths](../../services/kernel/src/semantic/slots.ts)
  used pinned function bodies with in-memory inputs. After local rejection, the display path retained
  a deprecated candidate and the effective path had no current fact. Share the local choice rules if
  useful. Keep distinct outputs and visibility checks.
- **Reading identity and current interpretation.** The [reader guard](../../apps/web/src/books/reader/checkpoint-position.ts)
  rejected a different release with the same chapter and block IDs. A suggested new position is a separate
  operation from returning to the confirmed point. Keep the original reference through identity repairs.
- **Votes, counts and distribution.** The confirmed choice, public aggregate and feed ordering can change
  at different times. A retry of an earlier vote must not undo the newer choice. The
  [thread page](../../services/kernel/src/content/README.md#current-thread-reading-page) can omit unavailable
  reaction data. [Following](../../services/kernel/src/content/feed-publication.md#content-reaction-summaries) can withhold an affected batch and retry
  at the old position. A new design must preserve those separate outcomes unless their owners change them.

## First architectural pilot

Test whether a member can open a direct link to a reply when reaction counts are unavailable. A member
needs permission to read that reply. A vote count should have no bearing on where the link leads.

The [Web loader](../../apps/web/src/threads/thread-page.ts#L291) checks the slug with a full thread
request before loading the reading page. The [thread route](../../services/kernel/src/content/routes.ts#L823)
loads reaction data. The [composed reader](../../services/kernel/src/content/reading-page.ts#L1569)
already has a separate unavailable state for that component. This finding comes from reading the code.
An end-to-end test with the reaction dependency disabled is still needed.

- **Content and Web** should try resolving the canonical title and reply through the authorized reading
  operation. If a redirect must precede reply lookup, use a title-only result from the same owner.
  Keep the exact placement, audience, moderation and redirect rules in either design.
- **Community and Accounts** should exercise a workshop with no adopted entries. Open a titled link
  to a deep reply with catalogue enrichment and reaction totals unavailable. Check the reply, parent,
  return position and absence of invented interaction counts. Repeat after removing membership and
  after withdrawing the reply. Neither a title redirect nor a saved request may reveal protected material.
- **Feed and reaction owners** should verify the independent Following retry behavior on the same
  fixture. The affected page must resume from its original cursor. Keep the incumbent boundary if the
  link already works through the failure, if a required audience decision depends on the removed read,
  or if the new path changes the target.

Only after this comparison should owners try the same separation on cited posts and explicit publication
from private notes. A new vertical provides a second design check. A composition, two recordings and two
releases of one recording should reuse the existing identity and editorial system. Correcting the performer
on one recording should reach both releases of that recording without changing the other performance,
rewriting community discussions or migrating anyone's private progress.

## Limits

All experimental figures above come from deterministic schedules or local prototypes. The experiments
did not validate production failover, browser behavior, distributed locking, real traffic, or a capacity
multiplier. The hardest open question is how to stop a delayed sender after a change of authority,
including retries and restarted workers. A successful election alone is insufficient. If disconnected
shared reads become essential, compare narrower durable grants whose holders must drain or be fenced
before conflicting writes complete. That alternative moves the risk to withdrawal latency.

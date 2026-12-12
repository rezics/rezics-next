# First-post Incentive

In the private trial, an admitted person earns 100 XP on contribution track version 1 for their first eligible opening post, reaching level 2 from level 1. Content supplies the committed original publication identity and verifies the opening post's current eligibility and disclosure. An ordinary publication admitted by Content policy qualifies for this trial. Drafts, replies, subsequent revisions, historical imports and a second opening by the same person do not qualify.

## Admission and reward ownership

The host supplies affirmative trial admission and authenticated first-publication evidence. A host without a trial registers no consumer. The effect carries only the original event address. Work schedules the workflow in its relay admission transaction and uses the source partition for queue ordering. The workflow authenticates the original before opening a new recipient record. Owner adapters apply their current admission and their action's policy when a new write is possible. They return historical results for exact reconciliation without making another award or credit posting.

Incentive opens one record per account and creates three action IDs atomically. The account key survives deletion or replacement of the post. Each action commits its exact owner result independently. A thrown or unavailable leg stays pending. An authoritative business refusal is terminal once the owner's policy has settled it. Other actions can finish while a leg is pending. A repeat run skips recorded actions. A lost acknowledgement repeats the same owner key. Concurrent repeats converge on the exact recorded result, and a differing result is a conflict.

Progression owns integer XP, level thresholds and linked compensation. Achievement owns definitions, qualification, awards and their disclosure. Economy owns the test programme, spendable credit, the exact ledger receipt and reconciliation. An authenticated whole-post withdrawal seals new issuance on the retained original and appends a linked negative XP entry once through Progression. An in-flight XP write holds the source row until commit. Confirmation then finds and compensates the exact grant, including after a lost response. Restoration does not open another first-post reward for this trial. Any Achievement or Economy correction follows a command owned by that domain.

## Recipient view

A verified account with current self and trial admission reads its own progress. Reward status is visible when the authorized owner view agrees with the retained result of that action. Pending rewards explain that the original post is recorded and offer a refresh. An authoritative refusal explains that the request was ineligible under the reward's rules. The separate XP explanation comes from Progression activity. The summary contains no post title, URL, source key, award key, issuing identity or unrelated account data. A source link requires a separate current Content disclosure check. Closed admission returns a uniform empty shape.

## Cost and retention

Each account has one source record and three action records at most. A unique source-event index identifies resumed work and a primary key on `(account_id, kind)` selects at most three actions. Admission uses one account point read and one insert of up to four rows, plus one read on an admission race. Settlement uses one point read and up to three owner calls and three point updates. Retries keep three action IDs and at most three bounded owner receipt IDs. Index probes grow logarithmically with admitted accounts. The workflow input carries the source event address only.

The exact `account_id` primary key is the owner locator for erasure. The ordinary Worker subscribes to the retained native Account tombstone. It deletes the source, its three cascading action rows, and the version 1 Progression entries in the native relay admission transaction. The Account erasure frontier waits for that transaction through the effects checkpoint. Native correction holds the active Account fence on both writes. Achievement and Economy apply their own retention rules.

## Private trial process configuration

Set `KERNEL_FIRST_POST_TRIAL` on the Kernel HTTP and worker processes for the trial. Its JSON object names one
`accountId`, a UTC `startsAt`, a test credit `programId`, `assetId`, `issuanceSource` and positive integer
`amount` as text. Use the configured `KERNEL_ECONOMY_BOOK_ID` with its `test:` prefix and
`KERNEL_ECONOMY_NODE`. The account and programme must already be provisioned. Admission and reward reads still
require the recipient's current direct grants from their respective owners.

Use the same trial settings on relay-enabled workers sharing the Kernel database. All of those workers advance the
same durable effects checkpoint. Unset `KERNEL_FIRST_POST_TRIAL` to leave the trial closed on an ordinary host.

## Global and Realm Check-in

Check-in is a signed-in Account destination. Opening the page, signing in, posting, browsing Home or a feed, and
joining a discussion have no attendance or XP effects. A deliberate attendance request records the current UTC
calendar day in Global or one exact Realm. Check-in itself earns zero XP. The page uses the ordinary current Realm
membership listing to choose a Realm. A Realm request checks current native Realm authority.

The existing More menu on a joined Realm Home can open Check-in with that exact Realm selected. The URL supplies
the Realm identity. Web re-reads the current viewer's exact Realm and Realm membership before displaying the
selection, even when the Realm is outside the current picker page. Web rechecks membership for scoped
attendance, claims and history. Opening Check-in is read-only and each XP scope still requires its own grant.
The Web Realm panel uses the viewer's current platform exposure before requesting XP. Missing Realm XP admission
leaves attendance available without an XP read. Kernel checks the current grant on each direct XP operation.

`gate:checkin_global_xp` and `gate:checkin_realm_xp` are independent direct platform grants. Both are closed by
default. A broad grant and the other scope's grant confer no authority. Kernel uses these gates in every
environment. They govern the separate XP read and claim endpoints. Ordinary Account and Realm authority still
applies. A Realm claim also checks current authority to read the exact Realm's contribution evidence.

The first Global task recognizes a sourced catalogue proposal independently adopted into the current Global
selection. The Realm task recognizes an independently adopted proposal in the chosen Realm's Context when
that Realm also independently published the same Subject at or after the adoption. Each exact Realm decides its
own Subject publication, including when it uses a shared Context. Realm qualification requires a publication with
the native direct-account command witness introduced with Check-in. One candidate may receive independent awards in
Global and in a Realm that separately qualified it. A members-only decision remains in its Realm. The contributor
pastes a Subject link or ID on Check-in. Kernel identifies the eligible adoption and candidate from native
records for the authenticated author. Raw publication, votes, attendance, self-approval and a replayed candidate
supply no new XP evidence. See the [Semantic adoption contract](../semantic/README.md) and
[Community publication contract](../community/README.md).

One current-day task per scope awards 25 version-1 XP after today's attendance. A persisted day result remembers
the exact candidate and adopting revision. Concurrent or retried submissions converge on that result. Reusing an
old candidate in the same scope cannot make a new award. A new claim rechecks current selection, admission and
its native publication. Self readback returns the amount, level and completion state in the current scope. The
cited contribution's identity and text are excluded from readback. Achievement, Economy, ordinary publication and
the earlier private first-post trial keep their own authority.

On Check-in the contributor can open recent XP for Global or the selected Realm. The optional history read uses
the same current self, scope and exact platform-grant checks as progress. One history is displayed at a time.
Rows contain the UTC date, signed XP, event kind and, for a correction, its reason. Award, action and contribution
identities stay private to their owners.

Web leads with the requested Realm for a direct check-in link, after confirming the current membership.
A visit without a Realm starts with Global. Picking a Realm updates the return address without moving
the picker or resetting Global work. Each scope keeps its own attendance, task and XP balance.
The member can open the confirmed Realm directly. Show progress only when the XP read succeeds and
load history only on expansion. Group adjacent events by their own UTC day, preserving the signed amount
and correction reason on each line. Check a phone visit with Realm attendance alone and Global XP enabled.
Changing the account must remove the previous membership, activity and claim form together.

Attendance retains one row per Account and scope. Reads use keyed lookups for the requested scope. A claim scans
the latest 64 revisions of the exact Subject and considers only sourced candidates still selected in the chosen
Context. It returns at most 32 qualifying sources internally and checks one current publication head for a Realm.
Older contributions on a busy Subject can fall outside this first task's claim window. The daily entry and
scope aggregate commit together. An Account tombstone closes new writes and runs bounded deletion pages by
Account key separately from other reward owners.

For pilot appraisal, sample rewarded and unrewarded work against the same correctness, relevance and use criteria.
Compare 30-day retained qualifying contributions per eligible active contributor by scope and Realm size alongside
reviewer time, newcomer participation and correction load. Review clustered reciprocal approvals, near-duplicates
and bursts together with actual source and moderator evidence. Native distinct approval, source identity and daily
limits prevent common duplicates and self-approval. Votes and raw volume are supporting diagnostics. A flag calls
for a human decision and reason, with the source owner's appeal process. The scope split draws on [Reddit community
norms](https://doi.org/10.1145/3274301), the vote treatment on the [randomized social-news
experiment](https://pubmed.ncbi.nlm.nih.gov/23929980/), and the review signals on [Stack Overflow reputation gaming
research](https://doi.org/10.1145/3691627).

# Anchored reads with related labels

[Kernel Semantic](../README.md)

Use the [shared notation and operation bounds](cost-model.md) when composing these costs.

## Anchored read with related labels across manifests

- Touches: HTTP subject read. `readSubject` loads descriptive facts and the first 12 relation slots for each relation property on the type, then `readRelease` for related property labels and one batched related read per partition for the preview's targets. A warm `readRelease` reads the digest only. Grow M; fix the type, F, preview size and authorization evidence.
- Bound: Rows, blocks and statements constant in M. In-process work uses the type's relation properties, descriptive facts and bounded preview. A cold release read is linear in release bytes, once per digest per process.
- Growth check: `test/semantic/expansion.test.ts`: `subject commands and reads stay within budget at 10 and at 100 vertical manifests`, scales `[1, 10, 100]`.

Anonymous Global Detail first prepares current visibility and security revisions. Up to four
unmetered same-pool requests ready together can share one [point query](../eligibility.ts).
Each original keeps its own eligibility binding, database clock, deadline and Access check.
Use the shortest checkout deadline. A lone request, meter or private reader keeps its own
preparation. [Growth coverage](../../../test/semantic/growth-subject-reference.test.ts) requires
constant rows and statements and logarithmic blocks as unrelated Subjects grow on that route.

A later snapshot can group up to four revision-one Books at security revision zero. Check
current identity, Link coverage, up to eight Facts and eight present Global links. Access
verifies the original eligibility, native policy and database deadline on that observation.
A changed security revision, private reader or wider holder takes the full path.
The [item reader](../item.ts) may retain deterministic slot UUIDs for 256 Subjects per
application, with up to 64 property names of at most 256 characters per Subject. It still
reads current slots and checks collisions against the complete holder.

Summary and related labels use later independent snapshots. For a native one-label Book,
[each observation](../book-detail-display.ts) may group up to four ready requests. Reopen live
visibility, revision one, security zero, active home, release, label and absence of redirect,
merge, image and representative link. Require at most eight Facts. Every caller supplies its
own database deadline and Access decision. Only after Summary closes can its one related
noncreative Subject enter a separate group. Keep the ordinary readers for all other cases.

An ordinary anonymous Global visit with no session can publish the complete, validated
[Detail body](../book-detail-publication.ts) for its exact Subject and ordered languages.
Require a visible revision-one native Book, one label, no omitted Fact, no Source, media,
personal attribution or linked account, only simple quantities or dates and at most one
direct Concept. Accept inline public HTTPS citations with no credentials, query or fragment.
Bind evidence at the original holder and the actual Summary and reference
observations. A later probe alone could attach new evidence to old labels. Retain only
public bytes and input identities, for at most 60 seconds from opening, 1,024 entries,
64 KiB each and 8 MiB total including keys and proof. Never retain a decision or session.
Retain the bytes only after the mounted response codec finishes. The invocation that
observed the proof must return public JSON with the same ETag. Discard ambiguous,
private, aborted, oversized or failed captures. A cache miss uses the ordinary
response codec once, including all nested field normalization.

Group provisional hits within a listener, Access instance and admission stage. The
first visit requests Normal admission. Every waiting peer pays its own queue position.
An isolated visit yields one turn. A group overlapping another read can gather
for up to six milliseconds. With [two arrivals](../../http/read-arrivals.ts) in
the same lane in the preceding 20 ms, it can gather for up to 20 ms even if
both have finished. Count from leader intake including time in the queue.
Followers cannot renew this interval. Seal at 16 or before
any current observation. A departed caller releases its charge, even when it arrived
first. Reopen each candidate and prepare each caller's own permission under the
one active permit. A miss or changed proof returns the permit before the full reader
enters admission again. A selected Detail cannot spend its continuation twice.
The [native check](../../../test/semantic/book-card-publication-store.test.ts) queues
17 visits behind one permit, refuses the next, cancels the first and observes two
queries for the remaining callers.

A fresh [statement](../book-detail-proof.ts) observes at most 16 ready visits, 32 distinct
Subject points. Require matching store and restore lineage, active release and home,
title-input revision, unmerged visible original at security zero, no redirect or account
and the exact complete present Global link inputs. A ninth link disqualifies the point.
Materialize the two bounded input arrays together before expanding them. A connection
that warms on ordinary two-point visits must reuse a plan with indexed probes for
single, paired, missing, hidden, rejected and full 32-point rosters. The
[reference growth check](../../../test/semantic/growth-subject-reference.test.ts)
tests those visits against a dense rejected prefix and a large outgoing set.
Check root Link coverage at the **new** anchor and consume a fresh native Access decision
for each visit. A changed input, including an unrelated title input on either home, takes
the full reader. An unavailable dependency fails closed. Deliver the entire body with
that visit's session and the original ETag. The root revision alone cannot validate
related labels. Signed, metered, private and session reads retain their normal paths.

A delayed Links checkpoint need not evict otherwise current public bytes.
Only an otherwise identical Book missing Link coverage can trigger a
[second statement](../book-detail-publication.ts). Release the first checkout
and reopen every still-equivalent participant together before any Access
decision. Keep the original permission deadlines. Use only the final
observation for disclosure and session anchors.

Check at most one delayed Book per roster with the same [Events interval](../../events/log.ts)
and [Links classifier](../link-projection-inputs.ts) as the ordinary reader.
A lone cold original with one label can do the same in the holder query.
In both cases the comparison is relative to the original being disclosed.
Two Books can share a home and a keyword. A complete ordinary birth of
the second can leave the first Book's outgoing Links unchanged. Require
the exact birth shape and exclude the first Book from the affected set.
This proof says nothing about the shared keyword's incoming list.
Require a positive checkpoint in the active home epoch. Check every position
through this observation, at most 64 events plus one overflow probe.
Never retain the interval, advance a checkpoint or infer permission from it.
A gap, changed link key, omitted payload or pending merge prevents this
shortcut. The ordinary reader still owns the wait and refusal.

A cold Summary or advanced home can prove the selected label when language and cover are
unambiguous. Published packets require current lineage, release, home epochs, selected values,
Access, media and source fences. A second statement restarts that observation under repeatable
read with the original deadline. Redirects and newly selected editions require fresh decisions.

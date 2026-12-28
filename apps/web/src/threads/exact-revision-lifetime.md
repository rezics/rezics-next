# Exact revision reader lifetime

A valid history return leads the reader back to their place. A lost selection shows recovery text. Direct visits
have no selection to restore and skip that notice. The ready result alone supplies the current thread
link and its available title, the recorded byline and licence, and the immutable body. Only the available opening post can
confirm a different revision in the thread read. Opening the recorded revision makes no current reply request.
More opens Revision details in a dialog with selectable post and revision IDs and recorded sources.

After the body, readers can copy the localized exact revision address without a history receipt or open the
post in the live thread. The thread link targets the post by ID and leaves current disclosure to the thread
reader. Both actions disappear with the ready result.

## Compare a reply

On a published discussion reply, **Compare with current reply** checks the original wording against
the current version of that same post. Keep the recorded credit, licence, copy target and arrival route.
Both version links open clean exact addresses separately. Close returns focus to the trigger.
Translations and embedded history pairs do not offer this control.

The private, no-store exact reader requires the requested credential mode and matching provenance
for this action. It resolves a current revision ID, rechecks the recorded pin and discussion and reads
the other exact pin if different. Require a published reply with matching post, thread, board, author
and delegation. Losing access to the recorded revision retires the reading and comparison together,
then focuses the unavailable notice. A missing comparison side supplies no replacement text.
Closing, leaving or changing readers drops the result.

Compare visible original text by saved block identity and relative order. Index the two bounded
documents once. Exclude spoiler runs before counting changes. Omit footnote definitions, formatting,
link destinations and media. Render one pair at a time with an excerpt of up to 420 UTF-16 units per side.
Word alignment stops above 8,192 code units per middle span, 1,024 tokens per side or 65,536 table
cells. The excerpts remain readable without highlighting. Open the exact sides for the whole passage.

Check the [accepted answer](../../../../services/kernel/src/content/reviews-contract.md) independently.
A visible choice can match the recorded pin, the current pin or a different answer or revision.
An empty result is inconclusive unless a proven writer sees a selection ID and the same opening
revision and security revision. Only that observation can distinguish a cleared choice from one
still selected but concealed.
Keep selection IDs and writer advice on the server. **Check again** starts a fresh read. No atomic snapshot or
continuous freshness is promised. See the [printing example](../../../../docs/research/product-visits/answerchange.md).

### Find a passage in the comparison

**Find in both revisions** searches visible original text in the admitted pair. Submit a single-line
literal of up to 128 UTF-16 units. Match without case distinctions. Count non-overlapping occurrences
within visible runs, in recorded block order, recorded side first within a pair, then current-only
blocks. Shared wording counts once per occurrence on each side. An identical block needs only its
two positions in the comparison response. Use the recorded projection for both sides. Never join
through spoiler or atomic boundaries, even when the reader has revealed a spoiler elsewhere.

Enter and Shift+Enter move forward and back with wraparound. The first submission scans the two
bounded texts once. Retain the first match in each matching side of a block and every 64th match
thereafter. Binary search and replay at most 64 matches to locate a result. Changing the input clears
the old hit. Escape closes search and returns to its opener and the prior difference.

A highlighted match identifies one side. Underlining identifies changed words. **Show edits in this
block** opens the matching or next edit, or the last edit when the hit follows all of them. Use the
edit arrows within a block and the difference controls between blocks. When alignment exceeds the
existing limits, search still works. A unique nearby literal can locate context on the opposite side
without word highlighting. Otherwise use the exact links to check the passage.

Search and edit state stay local to the open comparison. Checking again discards the query,
coordinates and paired excerpts before the new read. Losing the pin or reader invalidates the whole
comparison. No query enters a URL, history read, saved preference or citation. See the
[second page count](../../../../docs/research/product-visits/answerfind.md).

## Disclosure and lifetime

An image marked for concealment keeps its alternative text and title out of the reveal control and tooltip.
The shared image reader applies that rule per occurrence before rendering any image description in current
posts, history or exact revisions. After reveal the reader receives the original occurrence, including its own
labels even when another occurrence uses the same media. Media admission and byte access do not change.

For a published text revision in a Realm, one optional Realm metadata read uses the admitted thread's place
and the same viewer credential. Only an active, readable Realm still selecting this post as its rules supplies
a name, a Home link and a link to the public rules on About. Compare the selected revision with the immutable
revision independently of the current thread opening. The Realm may still use an older revision. Never substitute
the current rules body or expose another revision ID. A denied, removed or unrelated Realm supplies no return
context. Global and non-text revisions make no Realm read.

The route loader captures the original post, immutable revision, locale and credential mode together with a
read-only session-cache observation before the existing exact read starts. That serializable binding travels to
the exact server wrapper and returns with the result. It records an expected reader for comparison, the original
observation generation, the request generation and a distinct response generation. It contains no bearer, access
token or raw CSRF value.

The server wrapper prepares the request once, uses that same prepared request credential for the unchanged native
read and derives actual credential mode and subject from that request. Expected route identity never supplies or
fills missing actual provenance. A prepared anonymous fallback remains anonymous. An incomplete or mismatched
session provenance cannot admit a private page. The native exact post and revision checks, current thread read,
status handling and bounded author, mention, vote and media enrichment remain the disclosure authority.

The exact reader is read-only. A healthy signed-in cache with a subject can read even when its CSRF token is
missing; the caller does not create a token or grant command authority. The independent Edition creation entry
keeps its existing eligibility and write guards.

One observer reads the existing `['session']` cache and starts no query, transport or poll. Each successful cache
replacement advances its synchronous generation, including equal-value replacement. Session error, removal,
account, credential or readiness change, unknown/sign-out transition and an observed away/back batch also retire
the owner. Fetching and observer notifications alone do not. Existing results, retained views and retry callbacks
are cleared or fenced before they can publish, retry, mount the Edition entry or affect a replacement visit.

An independent browser QueryClient adopts a serialized visit only when the session query preserves the same
serialized lineage and generation along with its observation. Matching only the final reader tuple is insufficient.
The sole
SSR exception is an actually anonymous route read from an unknown session observation followed by the first
signed-out browser preparation. Preparing a viewer retires that public visit and the route's existing
`sessionReread` refresh supplies the next read.

Target, revision, locale, credential mode, connection and final unmount retire the old owner. Strict Mode's
same-turn effect replay can reconnect a healthy visit; old connection generations remain inert. A current retry
captures a fresh binding and uses the existing route invalidation. Ordinary entry retains its native request count,
history isolation and public fallback.

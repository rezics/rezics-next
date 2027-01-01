# Realm claim caller lifetimes

The review and requester status panels bind private reads to one Realm target and one current browser session-cache
generation. Approval and withdrawal bind their intent to the original request row and CSRF token. Both panels
use the installed generated claim readers. Native operations own permission decisions. The generated exact
request status path is requester-owned and is never used to inspect a reviewer's selected row.

`realm-claim-caller-lifetime.ts` observes the existing `['session']` QueryClient entry. It records each data update,
including same-account CSRF changes and away/back transitions that React batches into one render. A visit is ready
only when `useSession` and that cache entry agree on a signed-in subject and nonempty CSRF token. Unknown, signed-out,
preparing, missing-token, target-change, cache-replacement and unmount transitions retire the visit. Retirement
withholds its queue, claimant, confirmation, receipt or status immediately and makes its queued work obsolete.

Every controller operation checks its visit immediately before each adapter read or send and after every await. A
retired prepare or retry cannot start an approval; an approval that resolves late cannot publish its receipt or start
the post-approval queue read. The review adapter closes over its original CSRF token. Same-visit uncertain retries
keep the original Realm, request, source episode and idempotency key, including recovery after the request leaves the
pending queue. Retirement hides the caller without determining whether a remote command was applied. A new visit cannot
inherit that intent.

Claim controls join the existing page departure owner, including sibling authoring work. Sending and uncertain
requests, approvals and withdrawals protect the original immutable intent. An approval or withdrawal
confirmation stays protected until the user confirms or cancels it. Stay keeps the same caller and confirmation without native I/O or a new key. Confirmed
Leave retires every registered claim caller synchronously before navigation continues, so late results cannot expose
a receipt, refresh the old queue or restore recovery. Leaving only retires local work: a command may already have
applied and is neither cancelled nor rolled back. Session/cache-generation, CSRF and Realm replacement immediately
invalidate protection through the private lifetime and never transfer recovery.

Decision: a validated receipt releases command protection immediately, including while the existing post-approval
queue refresh is pending; reading, preparing, untouched management and settled receipts add no protection.
An isolated claim boundary delegates session retirement to its private caller lifetime; an existing authoring page
owner remains shared. Departure registration adds no reads, sends or storage.
Claim registrations reuse the shared per-work Leave callback; other page owners retain their own departure copy.

The review route binds its loader page to the Realm and the signed-in subject, session query update count and update
time. A client loader also carries its QueryClient source identity. The subject and cache markers transfer authentic
server-rendered loader data through initial hydration without copying the CSRF token into loader data. Once hydrated,
a replacement session, target, QueryClient or disconnected visit must perform a new current read before showing private
data. The page is consumed once. Synchronous Strict Mode replay of an untouched mount keeps that same
page without a second read. A disconnect hides it immediately and discards pending work. A loader page
that fails validation for this Realm never seeds the view. The current visit reads its own queue once.
Each queue move can skip up to three empty native pages while the visit is visible and online.
Retry uses the failed cursor. A deliberate restart returns to the first page. Preparing an approval
inspects the exact request once, and each confirmed approval refreshes the first page once.
A conflict refreshes the current queue or uses the current first page from inspection.

If an approval reply is lost, the foreground reviewer inspects the original request once.
If the requester loses a submission or withdrawal reply, the original caller checks its own
current request once through the installed mine or exact reader. A lookup failure stops there.
These reads use existing authorization and participation checks. They never send a command,
infer approval from a date, or poll a pending decision.

The review reader calls `KernelClient.realms({ realmId }).claimRequests.get` with limit 20 and the exact opaque cursor.
Requester status calls the generated `claimRequests.mine.get` or `claimRequests({ requestId }).get` method. Both
readers prepare the current viewer credential and validate the installed response; there is no consumer-local GET
fallback. Installed current-review fields and exact inspection are recorded in
[`realm-claim-current-review.md`](./realm-claim-current-review.md).

The requester's exact receipt offers withdrawal only for the current pending episode. The claimant confirms the
one request and may retry the same native command after an uncertain reply. The existing foreground exact read
checks the current result. A valid withdrawal receipt releases departure protection before that read. Withdrawal
keeps the same request reference and records its timestamp. The Realm's request panel recognizes the terminal
receipt and does not offer another application for that orphan episode.

`tests/realm-claim-callers.test.tsx` composes both actual panels with a real QueryClient session cache and deferred
adapter results. The review and status unit suites retain their native transport, closed-payload and behavior oracles.

## Reading a request and deciding a claim

On the Realm, place the disclosed result and exact request link before a single history of the
episode. A successful submission establishes pending status until the next personal lookup. If that
lookup fails or returns no request, the submitted reference can still open the exact receipt during
the same admitted visit. Do not present the old pending state as current or offer a new submission.
Keep help about the reference and submission date inside Request details on both surfaces.

The requester opens one private receipt. Show its outcome, explanation and available actions before the
dated history. Keep the request and Realm references together under Request details. An earlier pending
request has no withdrawal control. Only show an eligibility date from the same episode. A requester
returns to the Realm, or to Your Realms when the read denies access or closes. Approval supplies no
management link.

The reviewer returns through the admitted Realm name. Without public presentation, keep the queue usable
and offer Your Realms. Each row identifies the claimant, account, request time and review action. Expand
the row for the original dates and references. Exact review replaces the list in place with the selected
account, full chronology and the effect of approval. Cancel restores the same row on the same page.
The named queue and its article stay inside the shell's single main landmark. Each review button
describes its own claimant, account reference and request date, including when names repeat. A keyboard
selection made as soon as the row mounts moves focus to the matching confirmation. A later focus
change, a different visit or a pointer selection cannot inherit that pending focus move.

The requester and reviewer receipt frames keep their decoration inside the available width. The native
request details disclosure remains keyboard reachable, and cancelling withdrawal returns focus to the
same receipt's withdrawal button.

A confirmed receipt precedes the option to resume the refreshed queue. An uncertain reply triggers one inspection.
Recovery of the original approval remains a separate choice. Neither page infers permission from a date.

During a manual same-visit check, page change or selection, keep the admitted receipt or list visible
with the shared activity bar. Suppress duplicate actions. Fresh visits start without prior facts.
A settled failed read removes the affected facts. Retirement takes precedence over every pending result.

The [December 12 reference review](../../../../ref/web/reference-structure.md#outside-references)
observed GitHub Discussions retaining the chosen community context and Reddit separating moderator work
from general activity. Here the return link carries the admitted place and the decision occupies the
queue area, including on a phone. The reviewer never enters a requester's private page to decide a case.

# Public Search result rows

Help readers identify a result, understand why it matched and open the right destination. Highlight
matches in the exact displayed title or alias. For a description use the verified fragment in the
same language. A unique occurrence may borrow surrounding text from the visible description.
Keep a repeated fragment isolated. A highlighted link keeps its full accessible name.
Keep additional explanations behind a disclosure. Missing evidence and optional profile data need no
row-level message. An automated account still carries its automation label.

The mixed result list admits one complete native page before rendering any row. Every hit has a closed summary kind and
the full `{ owner, kind, route, id }` key; summary identity must match the key, and each summary kind must match its
owner and native kind. React identity uses that whole key, so equal UUIDs from different owners, routes or kinds remain
separate results in native order.

The current public row shapes are intentionally small:

| Native key             | Current supplied summary                                                                                   | Canonical destination                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `library / collection` | `id`, `title`, nullable `description`, native cover/count/presentation, curator and bounded member preview | `/{locale}/collections/{id}`                                                                |
| `content / review`     | thread `id`, `kind: review`, nullable `title`, optional current author, excerpt and reviewed Subject       | `/{locale}/threads/{id}/{title-slug}` (the ID route uses `thread` when the title is absent) |
| `community / realm`    | `id`, `title`, current `address`, optional summary                                                         | `/{locale}/realms/by-address/{address} or /{locale}/realms/{id}`                            |
| `templates / template` | `id`, title, description, template kind, language and tags                                                 | `/{locale}/templates/{id}`                                                                  |

Template rows identify a ranking board or document and show use tags. They open the current public selection in
Templates. Editing, participation, attribution and definitions stay on the destination. The same identity restores
focus after returning to the Search page.

The adapter uses the admitted key and owner summary for each destination. It makes no reads or
changes to ranking. Reviews show the target, author and permitted excerpt. Respect spoiler controls
and never recover a withheld target from an older summary. Put an available historical score and its
scale warning together in revision details. An absent citation adds no caption. Preserve authors,
curators and credited-name matches. Keep image credits and badges off result rows and directory
cards, including images with licence obligations. Readers can find sources on the corresponding
detail page or alongside an opened image.

## Work discriminators

Use the compact creator and date facts to distinguish similarly named works. When the admitted
`workContext` has concrete, labelled statements, offer Details for that Work, Release or Recording.
Keep qualifiers with their statement and link item values to their disclosed current target.
Respect the supplied year, month and day precision. Unavailable, withheld and unsupported values keep
their distinct source states without generating filler or implying a negative fact. A bounded sample
never promises a further destination.

Search keeps native order, full result identity, summaries, descriptive facts and figures, Character/Person contexts,
`creditMatch`, and private overlays. It adds no reads, Subject hydration, sorting, context cache or controller. Existing
query replacement, current-reader retirement and ordinary Subject navigation continue to govern the complete result
page and browser return.

## Controlled personal actions

Decision: The controlled Search entry interface keeps admitted facts unchanged during commands, treats a lost or
unavailable native reply as uncertain, and coalesces successful or uncertain overlapping writes into one page refresh.

The general mixed Search host now mounts the controlled entry form and native score view. Release-search and
concept-browse retain their own hosts. Collection, Review, Realm and Account actions stay with their native owners.
The public loader remains public: a mounted signed-in reader obtains a private, no-store POST assembly, never a
private query-cache entry, URL parameter or public summary field. Share, reload and Back assemble current server facts.

Decision: Capability metadata exceeding one shared 1 MiB/1,024-chunk transport allowance withholds affected inline writes;
only the immutable standard Global question enables score writes, and conditional providers remain unavailable.

A single page-level capability projection uses the current authenticated release and operation exposure, separately
from entry existence. Show known Library status and the reader's rating, including zero. Keep
the admitted controls in a disclosure and their current choices in release order. Omit unadmitted
controls and empty status lines. Preserve recovery for failed reads and feedback from attempted
writes. A collapsed editor receives restored focus at its summary after a refresh.
The private envelope carries each original row's resolved Subject from the already prepared native identity batch.

`discovery-personal-state.ts` owns immutable admitted observations independently of suppressed display state.
`discovery-personal-actions.ts` builds native entry commands with revision/incarnation and explicit question-bound
score commands, including zero and absence. The reusable native score transport uses the existing vote PUT/DELETE
port; its optional observation header is verified by that writer on every prepared native attempt, before receipt
disclosure and execution. Conditional providers fail at `atomic_guard_unavailable` before any unlocked preflight.
Both native BFF adapters prepare the session and compare its reader and CSRF credential after the session await;
the native server still authorizes every command. The Library adapter's unavailable reply is conservatively uncertain.

Every action binds viewer, credential, locale, complete row, original/resolved Subject, question revision/scale,
request/page owner, registry/generation and capability/exposure observations. Observed retirement is terminal,
including an A → B → A cache transition. The registry persists for the QueryClient across page incarnations and
serializes each native entry or question/vote identity without queues. Independent entry/vote writes already sent
settle before one refresh. Pending, rejected, uncertain, successful and retired states remain distinct. Rejection
retains facts/drafts; success or uncertainty suppresses the entire private assembly without altering its observation,
then refreshes once. Late writes and reads cannot publish or roll back into another reader, request or locale.

The host preserves query, filters, ordering, expanded contexts and URL. Pending controls retain their DOM focus;
refresh adopts authoritative drafts for every duplicate. On disappearance it focuses the next surviving row, then
the restart action or result region, with preventScroll and the captured scroll position. Cancellation retains focus
when its control survives and uses the same fallback when it disappears. A focus moved outside the result region
is respected. Obsolete reads are aborted; native writes already dispatched are awaited rather than retried.

### Finite work per page assembly and command settlement

Let `P(L)` be the installed retained native page cost in
[the discovery query contract](../../../../services/kernel/src/search/discovery-query.md#complete-page-work-and-retained-state), with
`L <= 100`, `R <= min(600, 6L + 3)`, three raw windows, `H <= L` mixed hits, `S <= H` Subjects and eight kind rows.
It includes both ordered raw presentation batches, both public-figure batches, one private prepare/read/final-check
lifecycle and the retained finish/close guards. Duplicates, rejection and empty lookahead consume the original raw
allowance. There is no added per-row read, pool checkout or retry.

Each private web assembly performs at most three session preparations (initial, after capabilities, after the native
page), three metadata GETs (active release, exact release, exposure) sharing 1,048,576 bytes and 1,024 stream chunks,
and one `P(L)`. Capability projection visits at most `S` kinds. The combined serialized private rows and capabilities
must fit 65,536 UTF-8 bytes; ordered original inputs retain the native 100/16,384-byte bounds. The controlled target
snapshot independently enforces 100 originals/16,384 input bytes/65,536 evidence bytes, including repeated question
observations. An oversized snapshot withholds all private facts and controls, retaining admitted public hits.

A public initial load plus private bootstrap plus one mutation reconciliation therefore costs at most three `P(L)`,
six metadata GETs/2 MiB/2,048 chunks and six session preparations, plus the existing one session/exposure observer.
No native command hydrates a row. Each user entry action sends at most one native write, one conflict reload and
one removal undo-credential lookup through the existing owner adapter; each score action sends one native vote
write and no unbound question read. With `U <= S` distinct native identities, pending work is at most `2U <= 200`
independent entry/vote commands; each has its native finite command/transaction bounds. Competing duplicates and
retired actions add zero writes. Known rejection permits a new explicit user action, never an automatic retry.
Successful/uncertain overlapping settlement adds exactly one private assembly. Empty/final pages use the same
final authority check. A false viewer check retires the whole page without restart retry; ordinary producer failure
retains the independently admitted public page. Cleanup aborts at most one assembly and disposes one page/registry
subscription per incarnation; it starts no replacement read or continuation protocol.

## Collection curator context and following

Search and the directory share the same Collection card. Show the title, supplied description,
known curated count, presentation and admitted curator. Show a disclosed local handle beside the
display name so readers can distinguish similar curators. Preview up to three admitted member links
in native order and leave unavailable previews absent. Search uses the caller's return path.
On Back, match a preview by Collection, occurrence and Subject inside the same Search visit.
A directory visit retains the exact Collection occurrence.
Follow state stays in the private page envelope.

The mounted personal Search host consumes aggregate `collectionFollows`, checks its account and full source binding,
and feeds Library's existing `FollowControl`. The adapter makes no per-row GET. It passes explicit reader/credential
evidence to a no-store BFF and reuses Library's idempotent native follow writer. A confirmed reply refreshes the local
edge from the command result; a failed/uncertain reply retires that row's aggregate edge and exposes accessible failure
feedback. Pending never renders following success. Other rows and the cursor stay admitted. The existing permanent
session/exposure/credential/request/locale/source lifetime guard rejects delayed replies even after A → B → A.

The three personal Search files additionally include this envelope in the existing private byte allowance and suppress
it when the private page lifetime is unavailable; public cards never receive viewer facts. Browser and native broader
acceptance remains deferred to integration.
Realm rows consume the current public summary and reader-bound `realmEntries` from the aggregate. Public links use
the supplied Realm identity and optional address. Avatar state controls the existing display fallback. Realm entry,
membership advice and following retain their native source and current-reader checks. A listed private Realm
has a `preview` entry. The current presentation supplies reading and joining policy independently of
the viewer's advice. Show those labels and the title link even with an empty introduction. A private result
offers no follow prompt, selected media or direct membership action. The Realm resolves a visitor's link to the public introduction and handles requests for admission.
A public Realm title opens Home. The admitted entry action opens the rules in About.

Allowed commands call the existing Library Realm follow writer with a final
expected-reader/credential fence. They never join a Realm. The mounted Search lifetime shares the
existing no-queue command registry, announces pending/failure, and performs one aggregate refresh
after settled successful or uncertain commands. Known rejection keeps the current row. Refresh
failure keeps public presentation with private advice unavailable. Reader, credential, locale,
request and exposure retirement discard delayed writes and out-of-order reads. Query, filters,
scope, layout, continuation, focus and scroll remain in the Search visit; native entry links
use normal navigation so browser return restores the original URL. All advice is localized in the
eight supported locales.

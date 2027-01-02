# Realm ban management lifetime

`/realms/$id/manage?section=bans` mounts `RealmBansPanel` for an admitted operator. A bans-only
operator enters through Realm bans on the public Realm. View Realm returns to the original public
address and restores focus to that entry. Direct entry without the grant shows denial without the panel.
In a member visit the selected account supplies the Realm and target. Its own reason and expiry
fields replace the handle lookup and draft. Replacing that selection retires the whole visit.

The panel binds `RealmBansControl` to `realm-actions` for list reads, target resolution and commands.
On the bans page, Ban account and Inspect current ban precede the successfully loaded window. Opening either
disclosure is local. The former accepts an exact handle or local profile URL. Enter in that field can
request lookup only. Review the returned name, current handle and any alias change before selecting.
Selection focuses the reason field. Confirmation exposes the exact account key beside the reviewed identity.
Inspection accepts the same handle or profile link as well as an exact account ID.
Retry the resolved account address so a changed alias cannot silently change the subject. A command refusal that retires access removes the private controls and
receipts and announces the denial once.

The browser Panel requires both `useSession` and its actual QueryClient session cache to describe the same
signed-in account with a nonempty CSRF token. Unknown, preparing, signed-out and missing-token sessions admit
neither private lists nor commands. This is caller admission, never proof of native `realm:ban` permission.
The original CSRF token accompanies the command; a callback cannot borrow a replacement token.

One read-only cache observation per QueryClient records state, subject and CSRF transitions synchronously.
Its monotonically increasing revision records a batched away/back transition even when React renders only the
final tuple. QueryClient replacement is also a source replacement. It fetches no session, roles or other data.

The Control captures the original Realm, readiness, parent lifetime, read/write/resolve functions and initial
read object. Replacing any of them retires the private visit before rendering its successor. Retirement hides
and unmounts the private list, cursor, target, selection, reason, expiry, both confirmations, uncertain command and
receipt. Returning an old tuple does not restore them. A replacement ready caller obtains a fresh ordinary
native list. A repeated initial read object cannot seed another visit after replacement or disconnection;
a distinct initial object is an explicitly supplied new read generation for standalone callers.

The Panel and standalone Control also bind the original locale. A locale change fences pending sends
and settlements before rerender; rendering the new locale starts a fresh visit.

Realm entry uses the current viewer's exact `realm:ban` advice for `realm.bans` on that Realm.
The workspace mounts the panel on first entry and can retain it while another section is open. Revoking
the grant or leaving the workspace retires its list, pending responses and drafts. The private list
authorizes displayed controls. Each command checks its own authority. Setup, appearance and roster retain
their independent grants.

Layout cleanup disconnects synchronously and invalidates connection tickets. Strict Mode may reconnect the same
visit, restarting its outstanding read; previously disconnected work remains obsolete. A weak initial-read
retirement marker prevents a genuinely new mount from borrowing a disconnected visit's initial page even
within the synchronous effect-replay window. Default Panel mounts always perform a new native read.

Read generation, target intent and connection ownership guard every queued transport and settlement. Target
edits, selection, reason or expiry changes and cancellation invalidate old confirmation intent. Refresh replaces the
read generation and aborts lookup; abort is only an optimization. A single synchronous operation owner spans
final exact identity revalidation and the resulting ban send. Repeated activation cannot slip a second
command between them. Only the owning operation can release busy, and current recoverable failures release
it. A retired success, denial or transport failure cannot update the successor, refresh it or turn an accepted
receipt into an uncertain result.

Only an explicit uncertain retry resends the frozen command's exact Realm, target, action, reason, optional UTC expiry and
idempotency key. It does not perform a speculative new target lookup or invent a new intent. Refresh and other
commands remain excluded until that uncertain result is resolved or its caller retires. The installed
manager checks the active cursor once with the exact target. Only the selected-account observation
can show a current or absent ban. This check never settles the lost command. Retry cancels a pending
observation and uses the original key. A current success refreshes the list. A recoverable refresh
failure preserves its definitive receipt. Native forbidden, closed, signed-out and role-required
responses retain their existing meanings. Invalid cursors require explicit first-page Restart. Ban acceptance remains distinct from Accounts' membership
removal completion, and unban does not promise membership restoration or follow changes.

## Departure

Ban controls register with the existing page authoring departure owner; standalone controls use its boundary.
Nonempty target input, reason or expiry, an explicit selected account, either reviewed confirmation, and sending or
uncertain commands require the shared Stay/Leave decision. Opening management and inspecting rows are browsing.
Cancelling an unsent confirmation clears only that confirmation; remaining draft fields still protect departure.
Cancel returns keyboard focus to the review trigger. A focused confirmation or explicit retry hands focus
to its outcome even if disabling the button moved focus to the body. Tab, a pointer press, another focus
target or a retired visit cancels that handoff.
Stay preserves the exact reviewed identity, reason, expiry and confirmation without resolving the handle again or
generating a new key. An uncertain retry retains the original immutable command and excludes refresh.

Confirmed Leave synchronously retires the original visit gate, aborts lookup and invalidates operation, read
and intent continuations before destination reads. Late lookup, write and refresh responses cannot update a
replacement Realm or disclose old private state. Leave does not cancel or roll back a native ban. A definitive
receipt releases command protection immediately, including while list refresh is pending; another nonempty
draft still protects departure. These registrations introduce no native reads, writes or polling.

Decision: whitespace-only target input and reasons count as nonempty drafts until explicitly cleared.

## Current window navigation

Decision: retain eight preceding Realm/visit-bound opaque addresses, commit direction only on native success,
and distinguish current-window Refresh from deliberate first-page Restart through the shared departure owner.

A successful continuation retains the address it came from. Choosing an earlier page rereads its cursor and
removes later positions only after success. A failed direction retains its requested cursor and direction for exact Retry. An empty page can follow up to
three distinct continuations while visible and online. The next choice after that limit stays explicit.
Refresh rereads the active address without pushing. Restart clears preceding addresses
and omits the cursor. Expiration requires Restart. After eight preceding addresses, older addresses are discarded;
reaching that boundary explains first-page recovery. There is one replacing body, never cached page bodies,
forward history, inferred offsets, prefetch, persistence or hidden traversal.

The departure owner's local-leave hook retires drafts and reviews before a page read while preserving this
admitted visit's addresses and independent receipts. Stay preserves the page and reviewed confirmation. Route
Leave still retires the entire visit. Sending/uncertain commands exclude all browse controls. Read generation
retires selected inspection, confirmation and old callbacks even for equal successful replacements. Keyboard
Previous/Next/Refresh/Restart/Retry use the existing read-focus intent; pointer or moved focus never steals focus.
When the list read is forbidden, signed out or closed, the explanation receives that handoff.
These states offer no pagination recovery. The enclosing member visit keeps its own Back to roster action.
Revocation and source/Realm/session/locale/management retirement clear private navigation with the visit.

## Cost and verification boundary

Work is fixed per lifetime plus O(page size) rendering. The existing native page limit remains 20, target
lookup remains one exact handle read, and a fresh ban uses its existing final exact identity revalidation and
point command. There is no polling, history/directory scan, additional role read, per-row identity read or new
background work.

The moderator may enter an exact UTC end in either existing ban form. The review freezes that instant into the
command and the accepted receipt displays the native episode's end. Leaving the field empty makes the ban indefinite.
The current list and exact inspection display the admitted scheduled end. A new read after expiry treats the episode
as absent. Only the native command decides whether a new requested end remains in the future at its authoritative time.

List, exact inspection and selected-member unban confirm the opening episode returned by native ban review.
Show current status and unban availability in the row. Explain the effects on membership and access in
the confirmation alongside the reviewed episode. The selected-member action reads the exact episode
before it opens confirmation. The DELETE query retains that episode on retry. A stale or elapsed review
cannot lift a replacement restriction.

## Installed current ban review

The installed `KernelClient.realms({ realmId }).bans.get` admits the composed response and original
`selectedAccountId` query through the shared client owner's normal integration. Web derives its response,
query, identities, episode advice and selection types from that installed route. The native owner remains
[Current ban review page](../../../../services/kernel/src/community/docs/bans.md#current-ban-review-page) and
[the mounted schemas](../../../../services/kernel/src/community/ban-review-page-schemas.ts).
Web does not import the native schema or modify generated delivery.

The default Panel binds exact inspection to its existing `readRealmBans` server function, original native
HTTP adapter and QueryClient lifetime. An explicit selection reads one Realm/account with the captured list
frontier and limit 20. Retry retains that immutable input; it does not move the visible page, scan/refill the
list or infer exact absence from exhaustion. Native denial, unavailable inspection and admitted operational
absence have distinct explanations. An absent observation is neither a command receipt nor evidence that
Accounts completed membership removal. A missing exact observation stays unavailable.

Every operational row remains visible. Disclosed target/moderator labels and handles use only the native
identity projection. Links admit only its canonical `/@handle` destination. Concealed identities use the
localized Account label and operational key without a link; a null native actor means an erased moderator.
The admitted Realm title identifies the window. Each row shows the actual reason, start, scheduled end and
episode-bound native unban advice. Advice describes an observation; the original command still reauthorizes, including protected
role refusal. A removal observation cannot establish workflow completion.

Decision: retain four-field standalone observations with safe account-key fallbacks; the default Panel uses installed composition and only its admitted exact selection can establish operational absence.

`RealmBanCurrentControl` keeps its unavailable default for standalone callers without an adapter. Default
Panel inspection binds caller, Realm, exact account and frontier and copies the current episode, including
nested identities/advice, before confirmation. Editing, clearing or explicitly retrying selection retires the
confirmation. Page/source/caller replacement fences queued and late observations. List confirmation also
copies the reviewed episode. Cancel restores focus to the unban trigger. Stay preserves review; Leave retires
it through the existing departure boundary. Inspection does not change a draft, uncertain command or receipt.

The original writer retains immutable uncertain intent and original credentials, excludes duplicate sends,
and reauthorizes every command natively. Explicit new intent creates a new key; uncertain retries preserve
the original key. Successful commands refresh the ordinary list. Native accepted removal remains pending
until Accounts establishes completion, including after unban or reban.

The most recently accepted ban and unban appear above the list, newest acceptance first. The labels
describe the order of results in this visit. An unban has no supplied timestamp. Each distinct receipt
account offers one explicit current check when the exact reader is available. It uses the original
account ID and the current page frontier without moving the list. The receipt keeps its own identity
evidence even if another observation discloses a name.

An unban may repeat the label and handle shown at confirmation for that exact Realm, account and episode.
This visit retains them separately from the request, as plain text alongside the key. Retry uses the same
evidence. A concealed, missing or mismatched review leaves only the key. A subsequent list or exact observation
that conceals or changes the identity removes the label and handle permanently from that receipt. A missing
row alone says nothing about identity disclosure.

Rows and receipts use shared short identifiers with disclosure and exact copy. Compare the supplied
account and moderator IDs across the window and receipts so that collisions show the full key.
A confirmation always shows the full target key.

Each retained receipt keeps its original immutable command and idempotency key and a copied native result.
Starting another command, an uncertain retry, exact absence or a replacement current episode does not erase
the opposite action's receipt. Revoked admission and visit retirement remove both private receipts. This
bounded display is not native command history or workflow readback.

## Current-ban consumer cost and verification

- Touches: one native composed page per explicit Next/Previous/Refresh/Restart/Retry (including sparse pages), one exact selection per explicit inspection/retry,
  existing handle resolution and final revalidation only for a deliberate ban, and separate original commands.
  Identity/authority arrive from composition, with no per-row network fanout.
- Bound: page20, one exact selected episode, one immutable uncertain command, two accepted receipts, eight
  preceding addresses, one active address and one pending/failed request. Each address pairs the admitted Realm
  and visit with its native opaque cursor (at most 4,096 wire bytes): preceding cursors total at most 32,768
  bytes, active plus pending/failed cursors add at most 8,192; the replacing page retains its existing next
  cursor bound separately. Realm IDs add 36 ASCII bytes per address and visits are scalar references. No
  retained bodies/history, polling, hidden refill or global lookup. Rendering/copying is
  O(page size plus admitted bytes), using the installed response's native bounds.
- Growth check: `tests/realm-bans-window-navigation.test.tsx` advances beyond eight addresses and natively
  revisits the retained prefix with one twenty-row replacing body, exact failure retries and explicit expiration
  recovery. Each activation makes one page request, independent of prior windows; the focus group covers
  committed read handoffs and caller retirement. Native 256/1024/4096 obligations below remain separate.
  `tests/realm-ban-current-installed.test.tsx` exercises 1/10/20 composed rows through the actual
  default Panel/Control, original server validators/handlers, generated native HTTP client and QueryClient.
  It covers identities/destinations, explicit exact retry with the same frontier, unavailable/denied/current/
  absent selection, duplicate exclusion, uncertain unban retry, deliberate reban with a new episode/key,
  independent receipts, pending removal and retirement. Browser/server plumbing and HTTP responses are
  authored fixtures, not native authority or physical growth evidence.

`tests/realm-ban-current-boundary.test.tsx` retains four-field unavailable-fallback and sparse continuation/
replacement coverage. `tests/realm-ban-current-selection.test.tsx` retains the injected observation seam's
unchanged writer/confirmation assertions. `tests/realm-ban-lifetime.test.tsx` retains original admission,
replacement, queued sends, current recovery, bounded20, cursor restart, native denial and immutable retry
assertions. No unchanged writer assertion is removed.

Original frozen acceptance, native preparation/authority/all-pool growth, controller verification and rendered
browser/Storybook integration remain deferred to the controller after integration. Content/Accounts retain
native 256/1024/4096 current-interval/history/identity/authority and registered completion evidence. Consumer
fixtures, installed typing and the older source-only deliveries establish none of those outcomes.

The current-review stories show composed disclosed/concealed identities, erased moderators, exact current/
absent/unavailable/denied states and selected-episode unban confirmation. Their responses are illustrative;
the installed adapter journey and native producer evidence remain separate.

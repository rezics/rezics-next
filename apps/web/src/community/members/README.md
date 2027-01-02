# Realm member management

`/realms/:id/members` is a private destination linked from the creation receipt and Manage Realm → Community.
It takes the Realm anchor, never the containing Space ID. Navigation admission grants no enumeration or command
authority. The installed route uses the session-scoped native source; `boundedRealmMemberPage` remains an explicit
unavailable composition fixture with no network calls. An ordinary member receives no roster or commands from this
interface.

The browser passes the handle lookup and write operations into the native source. Keep its live page bound
until the roster read resolves. Copying the source with a spread reads the initial zero and discards the first
valid page. An explicit self-join refusal on the manager's own absent account explains who can add them.
Unknown advice does not establish a ban or permission to add.

Decision: management discovery uses the existing exact-Realm `realm.update` permission or current appearance
`canManage` observation, both owned by `realm:manage`; ban-list admission and Space-only grants do not qualify.
The management host supplies these observations without a new probe or a private query snapshot.

Decision: bind page authority directly to the producer's stable HMAC for the current Realm, viewer and partition epoch; the consumer copies it unchanged and never derives it from an Account ID or membership state.

Decision: interval tokens are opaque within their exact Account selection; tokens need not be globally unique across
different Accounts.

Decision: each visit retains at most eight admitted predecessor cursor coordinates, plus its current coordinate and
one staged target. More, Previous and First change accepted history only after a ready page matches the current Realm
and page authority; a failed target retries exactly without popping history.

## Producer boundary

The installed [native producer](../../../../../services/kernel/src/community/docs/members.md#realm-member-page) mounts
`GET /v1/realms/:realmId/members` (`realm.members`, public operation exposure, private `realm:manage` admission), with
optional exact `accountId` inspection. Its installed schema caps pages at 20 rows, names at 4,096 UTF-16 units, cursors
at 4,096 characters and serialized responses at 600,000 UTF-8 bytes. It publishes add, remove, ban and unban advice
and an unavailable role variant. It publishes no media grants. Its rows and selected observations expose the
producer-owned opaque `episode` binding; a leave/rejoin changes it. Ready pages also carry the current Realm label,
producer page bound and viewer-scoped authority token. The installed generated `members.get` supplies the receiver
request, response, row, selection and action types; production calls that operation directly. The production route
wires a session-scoped source; the unavailable adapter remains only as the default composition fixture. The source
types remain consumer composition types, separate from the installed wire response. `pageBound` must come from that
installed producer when bound; fixtures use 20 only to exercise bounded composition.
Cursor bytes pass through unchanged. Selected inspection never moves the page cursor. Initial and forward
movement skips up to three empty windows. A concealed row is still an entry. A failed page retries the exact
attempted address, including after an empty page. Denial is distinct from empty or unavailable.

The visit starts at page one. The roster numbers the retained pages and the next page offered by the service.
Choosing a number stages its exact cursor. Page one retains its first useful address. Only a ready response from the current authority
changes the path. Going back discards later positions. Failed, unavailable and preparing reads keep
the target staged for exact Retry. Denial clears only the staged target. A thrown, retired or stale-source read does
not become an empty page or accepted coordinate. Disconnect and source, Realm or caller retirement clear all
coordinates. Page movement remains in the roster; the selected-member Back action returns to the same coordinate.

The visit indexes one admitted page and obtains one observation per deliberate selection. Selection captures the
exact account, producer-owned membership interval when selected from a row, and authority revision; an entered
Account ID never supplies an interval. The selected episode stays separate from its nullable interval so the consumer
can retire changed observations while allowing accepted-work readback to replace them. A reordered or replaced page
cannot substitute another account. Failed selected lookup shows no fallback identity. Concealment or interval change
removes the former page observation. Back from a concealed or changed account reads the same roster coordinate
under its original authority, preserving predecessor history. If the selection fails currentness validation, the
roster offers Retry at that coordinate directly. Neither path reopens the account or repeats a command.
Returning restores keyboard focus to the still-current account button. An entered account with no row
returns to the lookup input. The roster heading is the fallback.

When a disclosed member has no handle, compare the visible account references on the current page.
Reuse the resulting short reference for inspection and action review of that exact account.
Copying returns the full ID. The short text stays out of command and recovery data.

Refresh account rechecks the ready selection's membership and action advice at the same roster coordinate.
It uses the original selection address without a command intent. An entered absence can become a current
membership, including after a temporary failure and an explicit retry of that read.
A row selection stays bound to its original interval. Refresh and Retry focus the inspection
heading. If readback removes the inspection, focus returns to the roster heading unless the reader moved away.

Disable Refresh account while an addition, removal or ban has a draft, open review, pending read or command,
uncertain outcome or outstanding receipt. Check member status replaces Refresh for an accepted addition.
A ban receipt stays with its panel until deliberate departure or loss of access.

Realm, caller, session/CSRF epoch, locale, exposure or source replacement retires the old visit and all deferred
read/focus effects. The browser observes successful normalized session observations, including error/invalidation and
same-credential replacement, and both legacy and incarnation-keyed viewer exposure queries. Every away/back transition
retires the old visit synchronously, even when React batches it. Observer bookkeeping, another viewer's exposure and unrelated queries do not
retire a visit. Cache subscriptions last only while a visit or Panel observes them; no exposure or role read is added.
Effect replay keeps the original producer observation, including changes while its subscription is disconnected;
reconnecting cannot acquire a replacement lifetime and revive a retired interval.
All private visit data stays in component memory, outside query
cache, route loader data, metadata, storage and diagnostics. Native disclosure still owns all account presentation.
There is no avatar integration until admitted media grants and their caps are published.

Decision: accept producer-owned lifetime observations through the optional `observe` composition seam; invalidation
retires the entire connected visit and deferred selection/focus work without a refresh or a locally invented revision.
The producer must supply a permanently invalidated observation after any disclosure, account, Realm or interval change.
This seam does not publish native notifications or permit production binding before the exact interval is available.

## Requests and invitations

Open Requests and invitations to read one private `GET /v1/realms/{id}/admissions` page.
It contains up to 20 pending decisions and an opaque cursor. The bounded history retains at most eight
previous page coordinates and no previous bodies. A new request follows an explicit move, refresh or
settled decision. A refused read withholds the rows. Review the account, Realm, message and expiry before
confirming approval, rejection or revocation. An applicant with management access cannot decide their own
request. The decision includes both the admission ID and the account ID.

For an exact, eligible nonmember, the selected-account view reads one bounded admissions page for the
current invitation policy. Invite to join and Add member open separate confirmations. Both use the exact
account and membership observation checked again before sending. Direct addition skips recipient acceptance.
Inviting creates a pending record. It sends no external notification. Copy the ordinary UUID link and
share it privately with the recipient. Reopening the queue offers the link again while the invitation is pending.

Each write uses one session-bound POST and a new key per intent. Retry of an unconfirmed result reuses its
original key and operands. An approved request can be followed by Check member status for that exact account.
Only a fresh roster or selected-account read can confirm a current membership. Invitations and applications
have their own [recipient controls](../../../docs/realm-access.md#introductions-and-admission).

## Actions and pending work

The mounted production source makes its bounded native GET through the session-owned server function. It maps native
`member` to consumer `current` and `none` to `none`; absence is never treated as workflow `pending`. The composition has
one entered Account lookup,
uses the existing membership POST owner for selected add, and passes one selected identity through a narrow context
to the default `RealmBansPanel`. That Panel remains the ban/unban writer. Neither enumeration nor identity alone
supplies action authority.
Pending membership does not certify participation.

After a lost Add or Remove response, the active inspection checks that Account's standing once.
This replaces the old membership label, leaves the receipt unknown and keeps the original retry
separate. A changed identity or loss of access retires the inspection. Invitation delivery cannot
be inferred from standing and never schedules this read.

The add review names the exact Account and Realm. Its frozen intent keeps the Account, Realm, authority observation,
starting interval and idempotency key together. Interval proof stays local. On confirmation, reread the exact Account
and require the reviewed identity, authority, absence and add advice before sending. A definite
native non-application reports rejection. An uncertain result can be retried only by explicit activation with the
same intent and key. Keep only the latest accepted address for status checks in the current visit.
While the original inspection remains open, check that Account automatically. Back stops automatic reads.
Another lookup of that account, an absent membership or a temporary read failure keeps the check available. Fresh identity
is required to display a name. Only a current interval on the exact account confirms membership. Back then reloads
the same roster coordinate. Ban and unban continue through
their existing command owner, reauthorization, immutable command, uncertain retry and readback. Changed selection,
identity, advice or producer currentness retires the review before it can write.

The remove review is available for one selected current member when the exact native removal advice is available.
It sends the reviewed episode and roster authority to the mounted `DELETE /v1/realms/:realmId/members/:accountId`
through the private Web server function. The request also binds the original browser session subject and CSRF
observation and reuses its original idempotency key after an unknown outcome. Removal ends one membership
episode. A later join follows the Realm's ordinary rules.

The native acceptance returns one workflow receipt. The roster restarts from its first page and retains the receipt
through transient read failures within the current management visit. Automatic status reads check the exact Account under the
current roster authority. A confirmed absence or a different current episode establishes that the reviewed episode
ended. A still-current matching episode remains pending. A missing row from the bounded roster does not establish
the result. An admitted confirmation refreshes the roster again. Denial or session retirement clears the receipt.

## Cost

- Each forward roster request can follow three empty continuations. A roster move or an ordinary
  inspection can retry a named preparing read after 500, 1500 and 3000 ms. Checks wait while hidden
  or offline and stop at denial, an actual failure or changed authority. The preflight before a write
  remains one exact-account read. An accepted addition or removal checks the exact account at the same
  three delays, including any preparing observations in that budget. No automatic write or list scan.
  After the budget, **Check status** remains available. Back after concealment, change or a confirmed
  addition reloads the same coordinate. Other returns reuse the admitted roster. An accepted removal
  and a confirmed removal each refresh the first page. The unavailable fixture makes zero native requests.
- Bound: one native page of at most 20 rows, one O(N) disclosed-row index, one exact selection, at most eight
  predecessor coordinates, one current coordinate, one staged target, one accepted addition address and one
  in-memory removal receipt. Each retained cursor is at most 4,096
  code units under native admission. Prior pages and identities are not retained. The selected observation may stay in component memory
  during an explicit same-address status read so accepted work remains pending after a failed read; it is never shown
  as a fallback identity. Wire string and cursor caps come from the installed schema; media remains unavailable without published grants. Concealed rows carry no identity. The consumer rejects duplicate accounts,
  mismatched Realm/selection/currentness and rows beyond the supplied producer bound.
- Growth check: supplied 1/10/20-row tests pin finite consumer requests and replacement. Content retains native
  256/1024/4096 membership/history/partition growth. These fixtures cannot establish producer bounds or native cost.

## References and remaining visit

Follow the [roster read](../../../../../services/kernel/src/community/docs/members.md#realm-member-page)
and [membership lifetime](../realm-membership-lifetime.md) for the selected Account.
[Earlier interfaces](../../../../../ref/web/reference-structure.md#source-precedents) informed
recognition and keyboard recovery. Check roles, search, invitations, bulk operations and ban duration
against current native support before offering them.

Connected stories exercise ready, long/private names, sparse, denied, selected unavailable, pending membership,
revocation, and add rejection, uncertainty and accepted-pending through the existing membership command owner with
deterministic response fixtures. The mounted production source and generated receiver are connected; native execution
and phone390/desktop1280 light/dark keyboard review across all eight locales remain integration-owned. Existing
Storybook capture ownership remains unchanged. Consumer fixtures do not establish native 256/1024/4096 growth.

## Native read transport

Decision: call installed `members.get` directly and derive its query, response, row, selected observation and action
advice types from the operation. HTTP admission retains exact Realm/viewer identity, Account-scoped episodes and
mounted action operands; source projection never invents authority or optional method availability. Native execution,
browser review and growth evidence remain with the original member journey.

`native.ts` reads real mounted data and validates the producer-owned viewer authority and selected action advice. The
source copies viewer authority and producer page bound without synthesizing either.
`request.ts` resolves the admitted browser session and checks its subject before calling the native GET; `transport.ts`
keeps this explicit read private and outside route loaders. The receiver uses the installed generated GET; source and
typing evidence do not establish native execution. The read transport does not mutate membership or bans. Preparation stays
separate from a ready empty roster.

Cost: native read transport

- Touches: one GET per explicit request, with optional exact Account and opaque cursor; no hydration, refill, or scan.
  Session preparation uses the existing session owner. Producer authentication and nested native work remain charged
  to the mounted operation, not established by these receiver fixtures.
- Bound: at most twenty rows and one exact selected Account, 4,096-unit names/cursors and a 600,000-byte response
  validation ceiling. This validation occurs after native materialization and establishes no upstream physical bound.
  Closed actions preserve native reasons and admit only the mounted target and operands.
- Growth check: receiver tests fix one request independently of response states; native 256/1024/4096 work and the
  mounted route-to-command journey require separate verification.

## Management presentation

Open Members from Community in Manage Realm. A ready roster supplies the Realm name and authorizes the return
to `/realms/$id/manage?section=community`. All other states link to the public Realm by ID without preloading it.
A signed-out visitor can sign in and return to the same address. The [December 12 review](../../../../../ref/web/reference-structure.md#observed-pages-before-the-rebuild)
found that public navigation displaced the first management input on phones. Put the Account lookup and
roster directly below the title. Keep the section rail in Manage Realm. This destination has one roster.

On desktop and phone, match a name to the supplied reference and membership state before inspecting the
Account. A concealed row has no identity or controls. A row selection, exact handle, profile link or Account ID opens one inspection.
A handle lookup only addresses the selected read. Use that read for identity, membership proof and actions. Keep the Account and Realm references available for review. Show addition, removal and
ban actions only on their own advice. Escape cancels an open add or remove review first. Closing an inspection
restores the original roster coordinate and a still-current trigger or the roster heading.

Refresh this page rereads the current roster address, including an empty continuation, and keeps the
predecessor history. First and command readback still start at the cursor-free address. Refresh and
explicit cursor moves keep the current rows visible and inactive while waiting.
The visit clears its selection index before dispatch. A failure drops the old display and retries the staged
address. Denial or retirement removes all private rows, advice, receipts and the management return. Test these
transitions with delayed reads, long names, duplicate names, a sparse page and an accepted but unconfirmed change.

Inspect Members opens the private route through Community with a session fixture. Distinguish the two Mina
Lee rows by handle, retry the failed second inspection and cancel the exact removal review. Removal Recovery
uses a local command double to exercise an unknown result. Back and Escape must offer Stay before dropping
that retry. Staying lets the manager retry the same request and check the receipt. When the check button
disappears, restore focus to the result unless the manager moved elsewhere.

The [protected Realm journey](../../../tests/native/protected-realm-members.host.test.ts) starts from the creation
receipt with two same-name accounts. The creator selects, adds and removes through Members. A separate
signed-in reader reopens the original ID and reaches the discussion and the Realm title in Your Realms.
An anonymous document miss is followed by one check for the current browser reader. A miss for that reader
settles on the ordinary missing page, including when the root started the session read directly.

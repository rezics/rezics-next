# Realm discovery, claims and membership

Use [the directory interface](../src/community/realm-discovery/README.md) for search and return behavior.
A readable Realm, participation, a pending claim and authority to approve it are four separate facts.
See [Realm management](realm-management.md) for setup, publication and appearance.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Public Realm discovery

Search and the public directory share [`RealmDiscoverySection` and its types](../src/community/realm-discovery/index.ts).
The section renders public state with optional Continue and Retry callbacks. Search and Connect import
[`loadRealmDiscovery`](../src/community/realm-discovery/source.ts) directly so a read can run without loading the section.
For each valid page, the adapter calls `client.realms.discovery.get` once and
validates the closed `{ realms, next }` response. An avatar is null or a same-Realm image with up to twelve
published derivatives. Rows use guarded `MediaImage` or initials, preserve empty descriptions and link to
localized `/realms/{realmId}`. Listed private Realms can appear with their explicit public introduction.
The directory never substitutes their internal summary or derives participation from listing.
Native image metadata supplies the available public presentation without per-row reads.

The [native Community contract](../../../services/kernel/src/community/docs/discovery.md#public-realm-discovery) owns
qualification, ranking, expiry and anonymous disclosure. Popular covers the previous 30 complete UTC days,
Trending the previous complete UTC day. A sparse page retains its native continuation. One page request can
be pending. The client supplies the sort and opaque cursor. A failed continuation keeps the last admitted
window and offers Retry. A rejected cursor offers Restart from the first page. Platform closure clears the rows.

On the direct or configured Zone directory, same-tab row activation records the directory history entry,
current owner, requested cursor and Realm ID for one return. Back rereads that window and focuses the exact
link if still disclosed. A missing row lands on the named results region, a failed read on Retry or Restart,
and closure on the region. A reader who moves focus during the read keeps it. Modified link gestures use
the native anchor. Reloads and new tabs start from the sort in the address.
[Ranked directory return study](../../../docs/research/communities/directory-return.md)

The [Realm discovery results stories](../src/stories/realms/directory/discovery/realm-discovery.mdx) cover the section's
returned rows, continuation, empty, loading, unavailable and closed outcomes with source-contract fixtures.
The [Discovery Card](../src/discovery/discovery-card.mdx) documents the presentation used by these rows and the public
Zone directory. Each caller supplies its own admitted entries and destinations.

### Discovery costs

- Touches: one generated native GET per sort/page invocation; no per-row HTTP, account batch, permission read or refill.
- Bound: at most `min(limit, 20)` returned cards, matching the native examined-candidate cap; native query limits remain
  1–100 with default 20. Invalid local input sends no request. Continuations are preserved without automatic walking.
- Growth check: native Community owns discovery growth. The cases in
  `tests/realm-discovery.test.ts` establish adapter/presentation behavior only.

## Realm page

Realm UUIDs open at `/realms/{id}`. A current claimed address opens at `/realms/by-address/{address}`. The named
route reads `GET /v1/realmAddresses/{address}` and `GET /v1/realms/{id}/home`. The returned Realm must still carry
the requested address. The UUID route reads the current Realm and confirms its address resolves back to that ID
before redirecting. Otherwise it reads the home by ID. Each branch makes a bounded native read of the composed home
and leaves shelf continuation to the existing separate endpoints. An anonymous request carries no session bearer.
`tests/realm-pages-cost.test.ts` checks request and display bounds at 1, 10 and 100 fixture rows.

### Introductions and admission

Only the ordinary ID and address routes can fall back from a failed Home lookup to
`GET /v1/realms/{id}/preview` or `GET /v1/realmAddresses/{address}/preview`.
The [link reader](../src/community/admissions/route-read.ts) tries the actual Home with the current reader
before displaying a private Realm’s public title, address, optional introduction and membership policy.
A listed introduction can appear in search or the directory. Anyone with the link can see an unlisted
introduction. A public Realm omitted from those listings still has public discussions. Keep the private
summary, artwork, counts, discussions, shelves and management controls out of the introduction.
A full Home opens independently for every authorized reader, including an owner who has never joined.

A browser session can read its own pending request or invitation at
`GET /v1/realms/{id}/admissions/me`. An applicant can supply a message of up to 500 Unicode code points,
withdraw a pending request or reopen the link to see a decision. Requests expire after 30 days.
An invitation expires after seven days. Send the account-bound invitation from
[Members](../src/community/members/README.md#requests-and-invitations), then copy and privately share the ordinary
Realm UUID link, including when the Realm also has a name. A hidden Realm has no public introduction.
A signed-in invitee following that UUID can see just the Realm title and their own status. Declining or losing
the invitation removes that special access. The browser rechecks the session before showing anything private.

A visible Realm with restricted joining still lets readers open Home, subject to the current reading policy.
The Home membership control offers self-join only for an open public Realm. A nonmember with a direct read
grant can check their invitation or request from Home. Posting and management use independent native advice.
A request, approval or acceptance receipt cannot establish membership. The applicant can check again and
open the Realm when current membership is confirmed. Each private action sends one keyed POST and reads the
result for the same account. Unknown results offer the same request key and exact original body on retry.

A missed Home adds at most one preview lookup per route load. A private UUID miss can add one own-admission
check to decide whether to mount the invitation view. The mounted control reads one current record per mount
or refresh and stores it outside route and query data. No polling or per-result lookups are needed.
The [route stories](../src/stories/realms/membership/realm-admissions.stories.tsx) show these steps using
illustrative native responses.

### Missing links

A hidden Realm without an applicable invitation or read grant and an unknown Realm share the same missing state. [Shared link recovery](../../../docs/products/community/realms.md#if-a-shared-link-opens-page-not-found)
uses the shell's sign-in return policy for guests. Signed-in readers can check their own account at
`/settings#account` without passing the failed link to Settings. Back restores the original history entry.
Try again reruns the current route and its normal address checks. The missing state supplies no Realm
identity, membership decision or access command. The [public directory](#public-realm-discovery) receives
no address, name or filters from the failed visit. Only an explicit selection opens another Realm.

The named and UUID Realm routes share Home, Catalogue types, Discussion filters, Catalogue,
Publications, About and permission-gated Settings. Home links to the Realm's discussion feed.
A configured encyclopedia groups published Subjects under Characters, Works and Concepts.
Shelf continuations and publication returns retain their admitted address.

Join and Follow sign-in links on a readable Realm view use the current same-site address.
A discussion selection can survive sign-in. Its private cursor cannot move to the new
reader. About and Home show the Realm description, member count and rules. Settings checks
current authority for appearance, rules, schedule, members, questions, moderation, access,
classification and lifecycle.

[Discussion filters](../src/community/realm-catalogue-navigation.md#linked-discussion-subjects)
can work without an encyclopedia. Visitors can browse public Realms while public discovery is
open. The private directory needs explicit account admission. Selecting a model from an
opening or choosing a Realm field keeps the same publication place. Management still needs
a separate capability. Storybook supplies illustrative identities and decisions.

## Community page head

- **Touches:** Builds title, description, the first available published cover (or default share card), robots and one JSON-LD graph from the
  public Realm data already rendered by the page. An introduction, a private Realm or an unlisted Realm marks the page `noindex, follow`.
- **Bound:** 0 additional K, D, R or A; constant local work per page.
- **Growth check:** `tests/community-seo.test.ts`: unique localized metadata, public visibility, one WebPage and
  BreadcrumbList graph.

## My Realms

- **Touches:** One session read and `GET /v1/me/realms` for one page of at most 20 Realms; the next page is a cursor.
  Each link goes to `/realms/<id>`, which resolves it when followed. Joining or leaving sends one
  `POST` or `DELETE /v1/realms/<id>/membership` with an idempotency key.
- **Bound:** 1 K and 1 D for the page, and 1 K and 1 D for a join or leave; 0 R and 0 A. No per-Realm reads.
- **Growth check:** `tests/realm-pages-cost.test.ts`: `my Realms is one page read, however many Realms the person has joined` at 1, 10 and 100

The signed-in Account menu links to My Realms. The page remains private and `noindex, nofollow`; it renders only the
current account's native membership page and links each Realm by its native id.

## Realm lifecycle controls

The Realm settings page uses the native lifecycle, removal and restoration methods. A current active removal
requires native `mayRemove` and the corresponding `moderation:takedown` viewer operation. Removed Realms use the
private lifecycle reader’s restoration advice. Intents preserve the selected Realm, reason, current lifecycle version,
expected head and idempotency key through uncertain replies. One visible read follows a conflict or unconfirmed
response. It can show a changed state, but cannot confirm the command or authorize a link. A conflicting request
requires explicit review before another change.

Removal retires the rendered Realm. A restoration link requires a current active Realm and a readable Context.
Before linking, the adapter rechecks the same head and lifecycle version across Context authorization. The bounded
lifecycle tests cover both fresh reads and uncertain command recovery.

## Realm leave recovery

The existing `RealmMembership` keeps participation unchanged after a refused leave. Its recovery region in
`community/realm-leave-recovery.tsx` separates an explicit native RFC 9457 `effect_status:not_applied` from a lost,
malformed or otherwise uncertain response. Only a leave response matching Accounts' declared `409 realm_last_owner`,
standard type/title, `retryable:false` and `not_applied` supplies the specific ownership explanation. Generic denial
offers conditional policy guidance; membership, creator identity, role data and error details supply no ownership
verdict. Only the native guard can establish the ownership refusal and current leave authority for that Realm.

An explicit Review ownership and access action mounts the original Accounts `ResourceAccessLink`. It reads genuine
current `readResourceAccess` authority only after signed-in hydration, then links to localized `/access/{resourceId}`.
Denied or unavailable Access hides that link and retains the explanation. The existing Access page can add another
eligible explicit owner; it does not expose the native atomic transfer helper as an HTTP/UI operation. After resolving
a refusal elsewhere, Check membership reads both native membership and participation before releasing the old intent
and allowing a new leave request. An uncertain still-member/pending/denied read retains the original action/key;
explicit retry reuses it. Checking never sends another leave. A `202 {workflowId}` still enters the existing pending
flow with at most four authoritative refreshes and manual read retry. Independent Realm following is unchanged.

Review the Joined menu on the exact Realm address with `pages-community-realm-leave-recovery--owner-required`,
`--generic-refusal` and `--uncertain-retry`. The last case retries the same key and stops at accepted work awaiting
fresh standing. The standalone membership controller retains its bounded checks in
`patterns-community-realm-leave-recovery--accepted-pending`. Use `--recovery-section-hierarchy` there for denied
Access and separate membership and recovery headings. These stories simulate receipts and refusals without
granting access, transferring ownership or claiming a successful departure.

Cost: one native leave per explicit intent/retry, no automatic command retry; one existing membership + participation
read per recovery check, and one current Access read per explicit review mount. There are no per-row reads, permission
mirrors, grant writes or new membership workflows.

## Realm claim review

The existing Realm home mounts `community/realm-claim-controls.tsx` in its management area. The native Realm
GET continuity is retained in `RealmHome.continuity`, so an orphan's settings, board creation, publication and
management stay frozen from the first render while readable boards remain available. A later current owned read
releases that freeze without claiming that this viewer is the owner or granting an action. Native container
removal remains separate; denied Realm reads conceal its old shelves and request reference, without selecting
Global or changing its Context pointer.

The default panel uses the first-party BFF/session/CSRF transport. Current admission comes from the existing
`GET /v1/realms/{realmId}/participation`, which checks both participation and read eligibility, bracketed by native
Realm reads with matching Realm head, Context and continuity. Missing continuity or admission offers
only unavailable request status. Signed-out readers use the existing sign-in return route. No role label,
creator, membership, Global authority or browser clock grants the request action.

`POST /v1/realms/{realmId}/claimRequests` sends `{}` with the exact retained `Idempotency-Key` and displays only the
returned pending request reference. The original 720-hour date is informational; native command time decides
eligibility. Pending means submission awaiting a platform decision, never approval, queue priority or ownership.
A lost reply retains the same intent and key for explicit retry. Current denial preserves the intent but removes
the retry action; conflict requires a fresh native read and explicit review before a new intent. Refresh does not
rebase a saved intent or replace its key. Request references are selectable and copyable when current admission
still permits their display. No claimant list, approval control, staff flag or second ownership source is added to
the home panel.
An updated native page payload replaces the displayed source while preserving its saved intent and requiring
current personal admission again.

One read runs after hydration, then only explicit manual refreshes. The existing admission read makes two
Realm point reads and one participation check; an anonymous refresh uses one Realm read. For a signed-in readable
orphan, the panel also makes the bounded own-request recovery read described below, independent of board, member
or request count. Each request or explicit retry makes one native POST. No list, per-row admission, refill or
repeated polling is added. `tests/realm-claim.test.ts` covers the native client boundary, retained page source,
refusal, missing metadata, closure, uncertain retry and before/final binding.

Review IDs are `patterns-community-realm-claim--journey`, `--uncertain-retry`, `--refused` and
`pages-community-realm-claim--journey`, with the existing phone390/desktop1280 and light/dark globals. The Pages
story reuses AppShell and the same Realm page and controls. Explicit transport fixtures augment an existing Realm
recording; they do not prove native approval or visual acceptance. New messages use English base-locale fallback.

## Own Realm claim request status

`/realms/{id}/claim-requests/{requestId}` renders `RealmClaimStatusView` in the existing AppShell main.
The same `RealmClaimControls` that displays the native submission receipt links its actual request ID to this
page. It also links a recovered native own receipt after reload. No public owned state, role, profile or Realm
address creates a request reference. The only return link is the ordinary Realm route.

The declared producer reads are `GET /v1/realms/{realmId}/claimRequests/{requestId}` and
`GET /v1/realms/{realmId}/claimRequests/mine`, returning the closed `{claimRequest}` response. The point requires
a request; only mine permits null, meaning known no current own request. The exact request fields are `realmId`,
`requestId`, `state: pending|approved`, `orphanedAt`, `requestedAt`, `approvedAt: string|null`, and `currentEpisode`.
The original producer owns current claimant identity and episode selection. These GETs are absent from the
current generated client, so `realm-claim-status-native.ts` supplies an isolated typed consumer transport to those
exact routes using `KERNEL_ORIGIN`. The original generated reader takes its place when integrated. Missing source,
503, malformed responses and transport errors remain unavailable; none become an empty successful lookup.

Each invocation prepares the current real session, forwards only its bearer credential and performs two fixed
Realm/participation rounds around one exact own-request GET. Matching native Realm head, Context and
continuity are required before disclosure. Closure, revoked reads and revoked participation conceal the receipt.
The original native GET must enforce own-request identity before/final; the consumer adds no claimant store or
permission authority. Reads are private no-store, omit cookies and redirect following, and never call the
platform review queue. Approval is historical request outcome only. Current ownership and management still use
ordinary Access; the page offers no ownership mutation. All dates render the original native values in UTC.
An older pending episode is explicitly separate from current pending and approved outcomes. No approval timer,
new waiting period, new claim, enqueue, regrant or inferred approval is introduced.

On the existing panel's mount or explicit refresh, a signed-in readable orphan gets at most one current-episode
mine lookup. A matching native receipt blocks a duplicate start; null enables an explicit new request only under
the existing admission rules. Unknown recovery blocks a new start while preserving the original uncertain
submission's exact intent and key for native retry. A late lookup cannot replace a newer page source, episode,
intent or query. Updated unreadable page data also fences in-flight reads. Recovery is one bounded point, with
no request history, list, refill, drain or per-row reads. Status pages read once on mount and then only on manual
Check again: zero automatic settling refreshes, within the four-refresh maximum. There is no polling or progress count.
The existing empty-body native POST and platform approval component remain the sole writers.

Review IDs are `pages-community-realm-claim-status--pending`, `--approved`, `--unrelated`, `--unavailable`,
`--reload`, `--obsolete-episode`, and the matching `patterns-community-realm-claim-status--…` IDs. The Reload
Pattern exercises the existing receipt controls; the Page reload reads the same status component. Fixtures are
explicit declared response examples based on the existing Realm recording, not native outcome recordings.
Web owns ordinary 390/1280 light/dark review and screenshots. No native or visual pass is claimed here.
`tests/realm-claim-status.test.ts` adds the named return journey and focused identity, recovery, stale-response,
unknown/null, historical outcome and privacy cases.

## Platform Realm claim review

`/realms/{id}/claims` renders `community/realm-claim-review-page.tsx` inside the existing AppShell main. The direct
route requires a server session and is private, no-store and noindex. No home navigation link is inferred from a
role, membership or orphan date: the current home response supplies no permission-bearing review link.

[The generated queue reader](../src/community/realm-claim-review-native.ts) sends at most one
`GET /v1/realms/{realmId}/claimRequests` per page, refresh or retry. It prepares the actual request session,
uses its current bearer, sets `limit=20` and retains the exact opaque cursor. The optional `inspectRequestId`
selects one request for review. The BFF response remains private and no-store.

Validate [the queue response](../src/community/realm-claim-review.ts) before display. A native page supplies
`claimRequests`, `next`, `selectedRequest` and `realmPresentation`. Pending rows identify the Realm, request,
claimant, orphan episode, eligibility and request time. Reject extra disclosure, repeated IDs, wrong Realm,
more than 20 rows and a selected request that does not match the inspection. Preserve unavailable presentation
and historical episodes. Each Next replaces the visible page, including a sparse page with a continuation.
No refill, count, per-account profile read or polling is allowed.

Handle `platform_closed` distinctly, 401 as signed out and 403/404 as denied. Recognize stale and invalid
cursors from the corresponding 400/409 problems. Missing configuration, malformed replies and dependency failures
remain unavailable. Conceal prior rows on failure. Native selection, current and final DIRECT Global
`realm:approve_claim` admission and the original orphan episode remain producer decisions.
A pending row supplies no approval permission.

Review request inspects the selected request without the queue cursor and compares the original source before
opening an inline confirmation. The queue page stays available for cancellation.
Confirm sends the existing generated `claimRequests({requestId}).$approve.post` method, which resolves to
`POST /v1/realms/{realmId}/claimRequests/{requestId}:approve`. The BFF prepares the current session, enforces the
existing CSRF policy and quotes the saved idempotency key. It supplies no actor, role, ownership proof or permission
engine. Accounts' existing command alone decides current Global authority and installs the grant.

Only the exact native `{claim:{realmId,requestId,claimantAccountId,state:'owned',orphanedAt,approvedAt}}` receipt
matching the selected claimant and original episode renders success. A lost reply preserves the same intent and
key. Inspecting an uncertain result and recovering the command are separate actions. A validated approval
keeps its Realm and request references through a pending or unavailable queue refresh.
See [current claim review](../src/community/realm-claim-current-review.md#uncertain-outcomes-and-lifetime)
for exact readback, recovery and the limits on disclosure.

Story IDs are `pages-community-realm-claim-review--pending`, `--empty`, `--sparse`, `--denied`, `--conflict`,
`--uncertain-retry`, `--success`, and the corresponding `patterns-community-realm-claim-review--…` IDs. Pages use
the actual AppShell and integrated review source, with existing phone390/desktop1280 and light/dark globals.
Fixtures are explicitly declared response examples, not native recordings or claims of authority. The focused
acceptance file is `tests/realm-claim-review.test.ts`.

Compare `pages-community-realm-claim-current-review--accepted-approval-with-unavailable-queue` and
`--namesake-queue-recovery` in the [current review examples](../src/stories/staff/communities/realm-claim-current-review.stories.tsx).
Both groups have the same name and claimant. Match the two references before resuming review.

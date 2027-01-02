# Review application access

[Auth pages](README.md) · [`consent`](src/consent.ts) · [`app-directory`](src/app-directory.ts) · [`owned-application-review`](src/owned-application-review.ts) · [`connected-application-review`](src/connected-application-review.ts)

A directory listing describes an application. The private review shows what it requests and what this account has granted. For publication, use the [developer console](developers.md).

## Consent

`/consent?client_id=<id>&scope=<space-separated scopes>` reviews a third-party client's request. The private
`GET /consent/<client_id>?scope=...` projection binds the exact bounded request, registered client facts, current
effective grants, pending reduction state, admitted acting account and native decisions. Its exact-self email is used
only on this private page; it is not labeled verified or returned to the client. The read revalidates the human session
and client while holding the existing issuance and consent locks, and returns `private, no-store`. Unknown requested
names remain visible with their literal identifier and an honest fallback description; query text never declares a
supported scope or grants access.

Each requested scope shows a localized description, identifier, and whether it is already granted, new, or unavailable.
Approval sends the existing same-origin `POST /consent` writer the exact reviewed account, effective grants, request and
the replacement union of existing grants with requested registered scopes. Native Auth checks the reviewed grant set
again under the consent lock before writing. A grant added after review makes the action stale and requires a fresh
explicit decision; it cannot be removed by an ordinary Allow. Requested names outside the registered client ceiling
remain visible but are excluded from the write. Success lists only the exact submitted scope set. Declining is a local
decision and never claims to revoke or undo an earlier uncertain approval.

The page never redirects and ignores arbitrary query destinations. The account-switch link uses only the supported
local `/login` return target for this exact client and request. Unknown and first-party clients show a localized
not-found message. Unavailable reads never become an empty review. Changed client/request observations, account changes,
page departure and restoration retire old results; restoration reads a fresh review before enabling decisions.
Uncertain writes remain unresolved and are never replayed automatically. Tab storage keeps only the minimum marker
context for the admitted account, client and request. A different account cannot resolve that marker.

## Review and dismiss a decision

Keep the acting account, recipient and new access together by Approve. Label unnamed clients by identifier.
Link the summary back to New access and keep literal permission codes in their respective groups.
After approval, focus the confirmed action with the reviewed application and acting account. Put
Review current permissions next to that result, ahead of the exact approved list and generic history.
Only the live approval can tie those details together. The check replaces that result with a fresh read.

When the application is missing or a review cannot load, **Look up this request again** checks only the
supplied client and scopes. Omit the lookup if the client ID is missing or the client or scope parameter
is repeated. The unavailable review cannot establish whether an earlier approval took effect or which
account was used. Link directly to Connected apps in Account security (`/security#connections`) to check
the signed-in account, the application's client identifier and its current permissions. Keep any departure
warning on this link.

Outside the live approval, unresolved notices and refusals precede the current request on the mounted `/consent` route.
History retains only the first unresolved classification and the latest interruption, acknowledgement, refusal or local
Decline, at most two generic records. Records carry no former account, client, scope, request key, payload, URL or
timestamp. A new acknowledgement explains only its own result; neither it nor a refusal, Decline or current read can
settle an earlier unknown. A fresh document makes no historical assertion without evidence; existing exact-request
uncertainty hints can still require caution when that same request is reopened. History adds no browser persistence.

Give each notice its own Hide label and explain hiding once. Hiding cannot cancel, confirm or undo native
work, clear an uncertainty marker, release a pending send, remove required review or change the request's departure
warning. An unrelated current read does not reconstruct a hidden notice. Dismissal focuses the remaining latest
notice, then the earlier notice, then the current review. This focus order keeps keyboard users on retained content.

The current request has its own heading and shows private client/scopes/account only from its exact native review.
Client, scope and invalid-query replacement synchronously retire the previous reader and callbacks during layout
cleanup. Pagehide synchronously clears private DOM before freezing; pageshow reobserves without approving. A retired
approval reply remains unknown even if it later arrives, and cannot clear another attempt's marker. Duplicate client
or scope parameters, including router-normalized arrays, admit no speculative read or decision. Read Retry is query-only, excludes overlapping reads and
provides loading feedback through failed, signed-out and not-found recovery. Pending reduction advice remains
separate from historical uncertainty. Allow requires current native review and deliberate activation; Decline sends
nothing. Protected navigation uses Stay/Leave and unload warnings. Focus moves away from retired private controls to
the generic notice, current review or current error. Fixed exits are exact review sign-in and Security;
no client-supplied redirect is accepted.

## Bound consent requests and responses

Whole-call costs: initial review, each query replacement, each explicit read Retry, focus return after blur and
cached-document restoration perform at most one exact consent GET each (zero if the client is missing or the request
is invalid). `privateAuthRead` owns one five-second deadline through headers, response body and private BFF transport,
and races retirement cancellation even when a transport ignores abort. The existing native currentness boundary
revalidates the session, client and request under issuance/consent locks; the consumer adds no authority mechanism.
Consent review receiving uses the fixed public `@rezics/auth-contract` consent response bounds,
shared with the native closed projection, independently of Security catalogue C and kind-consent's ceiling.
`readConsent` admits bytes through `readJsonBounded` before fatal UTF-8 decoding and JSON parsing. The allowance
counts every closed key and punctuation, all three 1000-entry/128-character OAuth scope arrays, client/account
IDs (1024 UTF-16 units each), nullable display name (100) and email (254), pending state and decisions.
Six bytes per text unit conservatively covers JSON escaping and UTF-8; the requested query's 8192-byte cap can
only reduce the projection. The error allowance comes only from native `authentication_denied` plus optional
`stale_review`. Headers never raise either GET allowance. The reviewed Allow acknowledgement contains
exactly `{account_id, client_id, requested, scope}`. Security uses the separate
[grant replacement](../../services/auth/protocol.md#project-reviewed-consent) response
`{client_id, scope}` for reductions. The Allow response byte allowance is
`JSON.stringify({account_id:'',client_id:'',requested:[],scope:[]}).length + 12*1024 + 2*(1000*(128+3)-1)`.
The two array terms cover both the reviewed request and the actual submitted union; the union can be larger than the
URL request. Six bytes per UTF-16 unit covers worst-case escaping for both IDs, and OAuth scope syntax is ASCII
without quotes or backslashes. The POST error allowance is
`Math.max(JSON.stringify({error:'authentication_denied'}).length, JSON.stringify({error:'authentication_denied',code:'stale_review'}).length, JSON.stringify({error:'step_up_required',effect_status:'not_applied'}).length, JSON.stringify({error:'account_suspended',code:'ACCOUNT_SUSPENDED'}).length)`.
These are the exact native denial, stale-review, step-up and suspension variants. A 429 uses the generic denial body
where returned; its `Retry-After` header never changes the body allowance.

Both reads and the reviewed POST admit actual streamed bytes before fatal UTF-8 decoding and JSON parsing. Overflow,
invalid UTF-8, malformed JSON, lost bodies and stalled bodies are unavailable; a malformed or excess post-dispatch
reply remains unresolved even when its status is 4xx. A legal acknowledgement must exactly match the frozen reviewed
account, client, request and submitted scope set. Each deliberate Allow performs one five-second bounded POST; its
signal covers headers and body and races a stalled transport. Native currentness and stale-review refusal remain
authoritative. There is no implicit resend, inventory read, marker scan, polling, prefetch or per-permission call.
Repeated activation shares the active read or decision; locale changes, history dismissal, Decline and Stay send zero
decisions and add no reads. Leaving retires browser receiving but cannot cancel native work. Return and Retry send
zero decisions.

Page paths render only for GET and HEAD. Other methods, including `POST /consent` and `POST /signup`, pass the
original request through to Auth at the issuer origin in production, or through the existing `AUTH_ORIGIN` proxy in
development. Auth's response returns unchanged, without page headers.

## App directory

The Account home and [developer console](developers.md) link to `/apps`. Anyone can browse reviewed
[Sign in with REZICS](../../docs/capabilities/accounts/clients.md#sign-in-with-rezics) apps that opted into publication. Read
one page of up to 20 public apps at a time from `GET /connect/apps`. Follow the returned cursor even
if no publisher on this page is eligible. No account or consent read is needed. Each app appears once,
with a representative platform, the service origin, homepage, privacy policy and support. A team listing
also links to the publishing organization’s public handle. When a name, host and publisher repeat on a page,
the listing and its links share a short distinguishing code. The same publisher attribution appears on sign-in review.
Current organization members can try a team client before publication. Personal testing is owner-only.

Choose an app’s name or open its public listing from a Realm. `/apps?app_id=<id>` accepts exactly
one lowercase UUIDv4. It reads only `GET /connect/apps?app_id=<id>` and accepts one matching app or
an empty result, with no cursor. A malformed link makes no directory request. If the app is no longer
listed, the page offers the directory. A failed read can retry the same ID. Neither path opens a
service or loads other listings automatically.

The detail page shows the current publisher type or public organization handle, origin and full reviewed
URLs. **Copy directory link** copies the public REZICS listing URL. If clipboard access fails, the link
remains selectable. External links send no referrer. Opening a link does not sign anyone in with REZICS,
share account details or change permissions. Personal connections remain in Security.

## Manage sharing

On `/connect/authorize`, inspect the requesting client and the exact account. Each requested optional scope
gets a separate unchecked control. A missing value is unavailable. You can still choose sign-in alone.
The [Connect policy](../../docs/capabilities/accounts/clients.md#sign-in-with-rezics) explains when an earlier approval ends.

A request for one book’s status shows its Subject ID before any verification. Choose the private preview
to verify with password or passkey, including the account's second factor when required. Review the
title and saved state on return. Only an explicit selection shares the book or edition ID, type and
current state. A changed preview requires another review. An already shared snapshot stays fixed until
access ends. Sign-in, cancellation and recovery never opt the reader in.

Open `/sharing` from Account, Connected apps or a recent sharing event. Each page shows up to 20 current
approvals, the client, selected categories and local expiry with its GMT offset. Actual reads may stop
earlier. An approval does not show whether a copy was fetched. Check the signed-in account above the list
and again at confirmation. For [apps with matching names](https://storybook.rezics.dev/account/?path=/story/pages-account-sharing--same-name),
compare the short client references. Each stop action and its confirmation include the same reference in
their accessible names. A confirmed change here reloads the first page. A changed review or lost
response checks the affected page once. A selected app in Security checks only that app. Follow-up reads
and cached returns include the [original viewer tag](../../services/auth/connect.md#review-or-withdraw-sharing).
A different session hides the private list. Current permissions never settle an uncertain command.
A denial or wait instruction leaves recovery deliberate. Disconnect in Security to end sign-in access.

## Review owned applications

Owned applications use the existing bounded native clients inventory, independently of granted consents.
The owned-app section links to `/developers` outside the deletion preflight.
Each row shows the admitted public name or localized unnamed fallback and native enabled/disabled state.
Duplicate or missing names include a distinct short reference. Local details show the exact copyable client
identifier and all returned configured scope tokens with the existing permission
presentation, including unknown-token wording. Open several rows to compare scopes. **Close details**
returns focus to the row you closed. Clipboard feedback stays beside the copied identifier.
These capabilities and ownership are not consent to act as the viewer or a current native permission decision.
Disabled does not assert consent removal, completed erasure or cancellation. An empty scope list describes
only that returned row.

Each accepted page reports its returned row count and presence of a next cursor, never a total. Next, Previous,
Reload current page and Retry this page each perform one bounded `loadInventory('clients', cursor, signal)` read
through the installed BFF and `privateAuthRead`; the existing Origin/cookie checks, native session authority,
owner keyset query, signed cursor validation and 20-row bound retain their costs. Within the existing read-only
transaction, each clients read includes one issuer-client admission query and one ordered owner-page query,
plus BEGIN/COMMIT and the installed human-proof preparation. These mounted read counts do not declare authority
preparation free. No separate preparation or
per-row authority calls are added. Expansion, collapse, copying, focus and locale changes perform zero native reads.
The Security entry/return preparation and other inventory costs below remain additional whole-call terms.

The Auth BFF uses the shared native `securityResponseLimits.cursor` allowance (8,260 UTF-16 code units);
each selected clients/consents request retains its existing one-native-page read cost.

Replacement reads remove old rows and details while visibly pending. Failed navigation retains its exact intended
cursor/direction for deliberate retry; only an accepted response commits navigation. Reload retains the accepted
cursor. Offer first-page restart only on later pages or after a failed read. Identifiers and scopes stay selectable
text; deliberate local clipboard copy reports success or failure only within its exact expanded observation.
Lifetime retirement synchronously clears private DOM, details, feedback and cursor-bearing controls. Source replacement,
unmount and late read/clipboard replies cannot restore retired data; fresh reads require the current parent lifetime.
No polling, background prefetch, command or consent-management authority is added.

Retain at most the last 32 accepted opaque previous-page targets in mounted memory; drop only the oldest
at the bound, and clear history on an accepted explicit first-page restart or lifetime/source retirement.

Connected apps is a bounded list of registrations. Lead with the configured name and use the client ID
when a name is missing or repeated on this page. Compare shorter IDs against this page's peers and keep
the exact ID in ambiguous action labels. Use local geometric marks derived from client IDs for recognition.
Marks can repeat. They convey no authority. The [native inventory](../../services/auth/src/security-inventory.ts)
supplies no logos, publishers or last-used dates. Do not request third-party images or join the directory.

Summarize one known capability ahead of identity or offline access, count other known permissions, and
flag unknown permissions separately. Preserve native exceptions. Explain when permissions cannot be
changed here, once for a wholly restricted page or with the affected application on a mixed page.
A restriction on editing grants says nothing about the actions the application can take.

Open one editable registration in place of the list. Make the full ID available for inspection and copying
and print it at confirmation. Read-only rows expand locally. Show all known permission names, explanations
and exact tokens in detail. Group unrecognized permissions and explain the uncertainty once per application.
For existing or just approved access, ask readers to compare the identifiers with what they meant to grant.
Never infer an action from part of a token. In deletion preflight, distinguish connected applications
with the short client references from the current page. Keep the full ID available for inspection
and copying, with local descriptions and tokens. This view remains read-only. Compare [unnamed applications](http://127.0.0.1:6010/?path=/story/pages-account-consent-permissions--unnamed-applications),
[permission review](http://127.0.0.1:6010/?path=/story/pages-account-consent-permissions--review-unnamed-applications)
and [retry after a full page](http://127.0.0.1:6010/?path=/story/pages-account-consent-permissions--full-page).

## Inspect or reduce a connected application’s permissions

Use one removal action for a single permission. Disconnecting developer sign-in keeps existing sessions
and stops any current optional sharing with that app. Copies already received cannot be recalled.
Stopping optional sharing alone keeps sign-in connected.
Other reductions end sessions. Put the admitted Security account, exact application, count and session
effect by confirmation. Omit empty retained lists. Keep ordinary restricted features distinct from
[hosted Vault](../../services/kernel/src/access/gates/README.md#hosted-vault), which requires a direct
grant. A client scope only describes what can be requested.

Keep each permission in place while editing. Mark choices for removal and keep the selection count and
review action in reach. Confirmation leads with the removed permissions and offers the retained list
by count. Each scope appears once. Editing returns focus to the last changed token.
Keep the application identity and status in place. Back to Connected apps, Cancel and Escape discard
the draft. Return focus by client ID, including a newly read-only row after a sign-in disconnect. If the
row disappears, focus the page heading. An unknown result offers a read-only check and keeps the history
notice. Announce the page count and keep the visible empty state and paging controls in the list.

For a developer client, show **Sign-in**. An `openid` grant can coexist with a current sharing approval.
Keep [Manage sharing](#manage-sharing) available for comparing apps. Inside one connection, **Check sharing
for this app** reads only that account and client on demand. Require an exact reply even for an empty result.
Show the approved categories and deadline, then review what to stop and keep. A confirmed change rechecks
the same client. An uncertain outcome allows a fresh check without replay. Return to the same connected row
and page. The app cannot act on the person's behalf. Disconnecting sign-in leaves current sessions intact. An acknowledged
removal reloads exactly one `/consents` page at the accepted cursor and keeps its navigation history. The existing
acknowledgement remains separate from the new observation. Show the disconnect result beside the exact
client only when that read returns it inactive without a pending reduction. Clear the row notice on a
new read or review. A signed-out read still clears private presentation.
Other clients retain their session-ending removal confirmation, including ordinary clients with only `openid`.

Connected-application reviews use one page-local controller and acquire the same write boundary until cancellation or a determinate result. Nonempty reductions carry the exact reviewed grant set to the native writer, which rechecks it under the consent lock before publishing a reduction barrier. If it changed, the page refreshes the current permissions and requires a new explicit decision; it never changes the reduction into Allow or resubmits. Explicit remove-all retains its existing meaning, pending reductions keep their ceiling, and uncertain reductions keep all security writes blocked without replay. Independent owned-client navigation remains available and consent navigation cannot discard a review.

Consent pages replace the previous bounded observation. The visible count describes only the returned page; an empty page can still offer Next, and neither empty nor short results claim an account-wide total. Reload current reads the accepted cursor without changing history. Retry this page repeats the exact failed opaque target and direction. Start from first page is a separate deliberate read; failure preserves cursor history, while acceptance clears it. Next records the formerly accepted target only after success, Previous removes one target only after success, and the mounted stack retains at most 32 previous targets. Each action makes one installed bounded consent-inventory read. Accepted navigation focuses the current heading; a failed read focuses its attached retry. Retirement, source replacement and unmount invalidate the target, cursor history, rows, selection and focus callbacks together.

Keep the accepted consent cursor separate from a failed target, commit Next/Previous history only after success, retain at most 32 opaque previous targets, and expose distinct current reload, failed-target retry and explicit first-page actions.

Connected-application reduction uses the shared native client/scope acknowledgement bound:
`JSON.stringify({client_id:'',scope:[]}).length + 6*1024 + (1000*(128+3)-1)` bytes, independent of catalogue C.
Security sends the reviewed grant set for a nonempty reduction. The issuer checks its size before applying
any change. Remove-all sends an empty scope array. The narrow POST admits streamed bytes before fatal UTF-8 and JSON within one five-second
headers/body deadline, including abort-ignoring transports. Retry-After cannot enlarge the error allowance.
Closed status-matched native refusals release the current lease; bare/malformed 4xx, generic 401/404, overflow,
timeout and mismatched success remain unknown. Retirement before send is unsent; after send it cannot cancel native
work or accept a late acknowledgement. The original authority signal follows preflight and receiving.
Connected-application history uses the mounted first-unknown plus latest-review limit. New deliberate review does
not settle an earlier unknown, and retired callbacks cannot replace current review or history.

Connected-application whole-call costs: Security entry and cached-document return each make one bounded `/clients` inventory read and one bounded `/consents` inventory read, at most 20 rows apiece. Each explicit current reload, failed-target retry, first-page action or Next/Previous transition makes one read for that inventory and cursor. A confirmed reduction first reads the same bounded consent page once to recheck the target, pending state and exact current grants. A nonempty retained set then makes one existing exact `GET /consent/<client_id>` review; remove-all makes no consent GET. Each path sends at most one existing `POST /consent`; nonempty reductions include the original `reviewed_scopes`, while remove-all keeps its empty-scope body. Every awaited preflight is followed by the existing operation-currentness check, including the exact consent read, and a final currentness check immediately precedes the POST. The response is classified only from its exact native result; no post-write inventory read settles an unknown. A known `stale_review` refusal permits one bounded current consent-page read and no second command. Return, Retry, pagination, focus, language changes and notice presentation send zero commands. There is no polling, full list scan or per-row authority read.

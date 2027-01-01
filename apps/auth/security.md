# Protect credentials and sessions

[Auth pages](README.md) · [`security-page`](src/security-page.tsx) · [`security-inventory`](src/security-inventory.ts) · [`security-reconciliation`](src/security-reconciliation.ts) · [`passkey-enrollment`](src/passkey-enrollment.ts)

Keep destructive actions tied to the original account and target. [Application reviews](consent.md) share the page lifetime. [Native inventories](../../services/auth/private-reads.md) supply the receiving bounds.

## Account protection

A protected sign-in continues through [installation proof](../../services/auth/sign-in.md#installation-and-approval)
before navigation. IndexedDB holds separate non-extractable installation and approval keys.
A WebAuthn verification additionally confirms each approval with the user. The QR goes to `/login#approve=<review-id>` and
carries no session or sign-in secret. The approver compares the installation fingerprint, target, time and
requested powers before allowing or declining. Approval grants no Vault access.

The [primary passkey counts](work-bounds.md#passkey-sign-in) cover Standard protection. Returning protected browsers add one
proof request. New devices add a scope choice and one completion check every 2.5 seconds while the five-minute
attempt remains pending. The approving browser makes two review requests and one decision. Security adds
one status request and, for protected accounts, a recovery status read. Protected passkey and email mutations
add two requests to confirm the exact action before the existing native write.

## Check an interrupted email change

Opening the email section starts one private status POST after the owner chooses **Change email**.
After an interrupted start, mailbox proof, application or notice request, or a stale review,
read that same status once within the current Security operation. The original account and session
must still match. The page and server accept only the same operation ID, or the submitted address
for a pending first request with no ID yet. Each status read has its own five-second limit. Denial,
session loss, a rate limit or a server request to wait stops this follow-up.

An unrelated or unavailable observation leaves only the option to check the current change again.
Keep the command outcome separate from the observed state. Verified mailboxes can lead to review.
Codes, resending mail, approval, application, notice delivery and signing back in require user action.
Only the reviewed application or the issuer's explicit session end can retire the old session as applied.

## Security

Security opens with the current identity and a checkup. The checkup shows session and passkey counts only for
complete, available inventories outside an active operation. It distinguishes an empty passkey list from a
partial or unavailable list. It makes no claim about account safety or the outcome of a previous request.
The sign-in, device and access links focus the selected section after the initial private read. A fragment
selects no account, client, credential or action. Moving within the page preserves drafts. Refresh and
cached return do not repeat the initial focus jump. The desktop checkup stays beside the tasks. Narrow screens
provide a return link while reviewing a section. On Back to the unqualified page, keyboard focus returns to
the corresponding checkup link. Review access granted to other applications separately from applications
the account owns.

| Destination | Task |
| --- | --- |
| `/security#checkup` | Review sign-in methods, sessions and app access |
| `/security#account-protection` | Switch to passwordless sign-in, manage approvers and security keys |
| `/security#email` | Change sign-in and recovery email |
| `/security#password` | Add or change a password |
| `/security#authenticator` | Manage a phone authenticator and backup codes |
| `/security#passkeys` | Review, add, rename or remove passkeys |
| `/security#sign-in-providers` | Link a provider for sign-in or remove an existing link |
| `/security#devices` | Review sessions, REZICS Library permissions and personal agent access |
| `/security#connections` | Review or remove access granted to applications |
| `/security#applications` | Inspect owned applications and open the developer console |

The page also links to `/organizations/new` and the destructive review at `/account/delete`.
One private BFF read of `GET /security-page` supplies the viewer, inventories and action advice. One
`GET /registration-page` supplies password limits. The ready view also reads the identity, authenticator
status and first pages of owned and connected applications. The checkup and section navigation add zero
requests. An unavailable authenticator shows no factor state and offers an explicit Retry of the existing
`POST /authenticator/status` for the same account and session. The view makes no kernel reads.

## Sign-in providers

Provider links are separate from app permissions. Read enabled providers and existing links in one
`GET /signin/social/links`, matching the account before showing actions. Each list contains at
most five providers. Disabled providers remain removable. Every change requires an explicit review
and fresh native authentication. Step-up returns to the provider section for a new decision. A link
callback must match the account reviewed before leaving. `POST /signin/social/unlink` names that account
and provider. Removal retires all provider sessions, so read the session inventory again after confirmed
or uncertain removal. Refreshing links never repeats a change. Password recovery and switching to
Enhanced also remove linked providers.

## Remove a specific credential or session

Exact-target removal reuses the admitted account-session reader and trusted
`AUTH_SECURITY_SCOPE_CONFIGURATION`; only a complete endpoint-specific native envelope settles a command.

Before dispatch, the BFF calls `readNativeAccountSession` through the existing Security issuer transport, which
forwards the original request cookie and signal to the configured issuer, applies the shared
`catalogue:<C>` or explicit `native-no-catalogue` configuration, and bounds `/session` with
`securityResponseByteBudgets(C).session`. It compares the returned account ID with the original exact target before
sending the existing `{ session_id }` or `{ id }` command once. Missing or invalid configuration/session data is
unavailable before dispatch; a signed-out preflight offers `/login`. No new session/currentness read is added.

The action receiver uses `securityActionResponseByteBudgets.session` and `.passkey`, exact UTF-8 maxima derived from
the native compact envelopes: `max(utf8('{}'), utf8('{"error":"authentication_denied"}'),
utf8('{"error":"authentication_denied","code":"stale_review"}'))` for session revoke; and
`max(utf8('{"success":true}'), utf8('{"error":"step_up_required","effect_status":"not_applied"}'),
utf8('{"error":"credential_effect_denied","effect_status":"not_applied"}'),
utf8('{"error":"authentication_denied"}'))` for passkey removal. It counts streamed bytes before fatal UTF-8 and
JSON parsing. Only `{}` confirms session revoke and only `{ success: true }` confirms passkey removal; extra fields,
malformed/excess/lost bodies and unmatched status/envelope pairs remain unknown. Step-up requires the native 401
`step_up_required/not_applied` envelope; the passkey attempt wrapper's 429 `authentication_denied` is a known
refusal; session unknown/foreign 404 requires `authentication_denied`. The native passkey refusal envelope is
`credential_effect_denied/not_applied`; 409 alone, or that generic envelope, does not identify a last-credential
refusal. Last-credential advice remains in the current Security inventory. Native `Set-Cookie` values are forwarded
unchanged before body receiving; a clearing cookie retires private presentation but never converts unreadable output
into acknowledgement.

Password changes, passkey prompts/removal and session revocation share one operation boundary: all other credential
and session writes stay disabled until completion or cancellation. Uncertain removal/revocation holds that boundary
through current-target readback; a present target permits only its confirmed retry, and proven absence returns the page
to idle. A determinate failure permits another operation. Account/session changes clear the boundary and private state,
and results from the previous page authority cannot restore them.

Exact session and passkey reviews show only native row fields and current advice, with Cancel focused first,
Escape to cancel and focus returned to the row or its section. Unsent review holds the same operation boundary.
A current-device review explicitly warns of local sign-out; passkey removal explains all-session retirement and
native last-credential refusal. Keep a refused last credential visible and disable its removal until new advice
arrives. Show the live check before generic history and return a completed check to its own inventory.
Readback never repeats a removal. A complete current inventory proves only current
absence; a truncated missing row cannot prove absence. Only a currently present target permits a newly reviewed
exact-target command. Recovery descriptions come only from a fresh present row; retained list rows are marked as previously shown until current readback.

Retired Security attempts use the mounted generic history. One invocation retains only its original account, kind and
exact id while active; late results cannot confirm a replacement target or republish retired details. A current
inventory proves only current presence or absence, never which earlier action ran. A truncated window cannot prove
absence. Same-account retry needs a fresh native review and confirmation of that same target; Retry itself and
readback send zero removals. Changed authority hides private target data while generic outcome history remains.

Entry uses one native `GET /security-page` and one `GET /registration-page` for password limits.
A targeted removal uses one native `GET /session` preflight and one exact-key command.
If the same Security page and session remain available, an acknowledgement or uncertain response
can add one private inventory POST with one native `GET /security-page`, including after signing
out other sessions together. A changed account or session withholds replacement data. Cookie retirement,
rate limiting and server-requested waits suppress the automatic check. A failed check retains a
read-only retry. No check sends a command, scans other pages or calls Kernel. A cached return uses
its own admission and review below.

The browser action wait remains twelve seconds: the sequential five-second native account check and five-second
command, plus two seconds for browser/BFF delivery. The original caller signal spans preflight, command and bounded
body receiving; expiry or abort after the shared issuer transport starts its command fetch is unknown. One invocation
sends at most one command; cancellation cannot undo native work. Target reads use the five-second private-read
deadline even if an injected source or browser transport ignores abort. Retired waits cannot publish or release
another operation.

## Review passkey enrollment

Passkey enrollment shows options preparation, the browser prompt, registration dispatch, and its confirmed or unknown
result as separate states. Cancelling before dispatch sends no registration request. After dispatch, a lost response or
page departure retains only the attempt identity, initiating account and uncertainty in mounted-page memory; restoration
loads current native advice and requires an explicit bounded passkey review before a new enrollment is available. A
matching name, visible row, empty list or truncated list never settles the earlier write. Finishing review acknowledges
only the inventory shown and does not claim whether that write committed. A blank name receives a browser-and-system
suggestion, which may not identify the saved passkey.

Enrollment review shares the configured account-session receiver (retaining native 403 denial)
and the ordinary inventory's native row parser. Session-before, passkeys and session-after retain the originating
cookie and one `privateAuthRead` five-second lifetime through headers, streamed bodies and delivery. Session bytes
use `securityResponseByteBudgets(C).session` from `AUTH_SECURITY_SCOPE_CONFIGURATION`, never current scopes;
missing or unusable configuration makes review unavailable. Passkeys retain the fixed native byte budget and
32-row limit; identifiers, names, dates and duplicate IDs are admitted at HTTP receiving, then declared fields
alone are projected. Native empty names are legal and use the existing localized display fallback. Failed or changed
final authority publishes no earlier rows. Unavailable review preserves uncertainty and explicit Retry; admitted
same-owner review and deliberate finish preserve original unknown history and never acknowledge the old ceremony.
This keeps exactly `GET /session`, `GET /passkeys`, `GET /session` for successful review, the existing deliberate
finish refresh cost, and zero enrollment, removal, approval or sign-in calls from review, Retry or focus.

Direct passkey review requires a boolean `truncated`. A full 32-row list is complete unless the query finds a 33rd row.

## Leave Security or restore the page

Security departure is protected by any nonempty new password, a nonblank passkey name, or an unresolved operation;
Stay keeps the in-memory review and focus, while Leave clears local authority and drafts without claiming to cancel an
operation already underway. The local two-action alertdialog focuses Stay first, contains Tab/Shift+Tab and
programmatic focus, and makes background controls inert and pointer-inactive. Escape chooses Stay once; only explicit
Leave proceeds. Stay restores a connected enabled initiating control, then the existing recovery/password/passkey
fallback. Close, pagehide and retirement restore prior inert and scroll state without focusing a replacement page.
Long labels wrap and the decision scrolls within the viewport. Session actions use their exact native advice as an
associated explanation, including step-up, last-credential and unavailable advice; an earlier unknown result remains
independent. The installed DTO has no separate unknown-advice value. These presentation paths add exactly zero Auth
or kernel requests, commands, persistence, retries or polling; existing whole-call bounds above remain unchanged.
Reload or close warns while protected. Cached-page return reloads the account,
credential/session lists and both application inventories before enabling their controls.
Only an unresolved destructive target's original account, kind and native id survive in page memory: for the same
account, return requires fresh explicit readback and confirmation; a different account discards that target. Failed
reads offer Reload, ended sessions offer sign-in, and return never replays a credential or consent command.

## Replace a password

Password replacement uses closed producer-shaped phase acknowledgements, formula-derived byte limits and
one five-second browser lifetime for each of its three POSTs; retries retain exact phase custody.

Password changes use the current native Auth password limits, shown locally with Unicode character counts and kept
within Auth's storage bounds, and require matching new-password confirmation. Before dispatch, the person reviews the
current account and the native session consequences. Replacing an existing password retires all sessions, including
the current one; adding the first password leaves existing sessions active. Security advice never discloses password-row existence; the review explains both outcomes.

The password wire contracts are exact: stage echoes the original key and subject with an Auth UUID effect reference,
`set-password`, and a lowercase 64-character digest; approval has an Access sealed reference and canonical UTC
millisecond expiry; apply has an Auth UUID receipt and a boolean replay flag. Key and subject echoes use the host's
actual 1,024 UTF-16-unit string admission. Their maximum streamed success bodies are 12,465 bytes for stage, 2,823
for password approval, and 69 for apply; either exact native error body is at most 66 bytes. The password approval
reference is an Access base64url seal plus a dot and 43-character HMAC, at most 2,768 characters from the exact
workflow/operator producer shapes. Stage, approval and apply each use the installed bounded reader before fatal UTF-8
decoding and JSON parsing. Auth checks Access approval output against the stage-purpose bound and canonical UTC
millisecond expiry before projection. Apply carries the reference through its dedicated bounded input unchanged. A
wrong status, extra or duplicate field, excess body, malformed body or lost body cannot
advance a phase. The seven native `credential_effect_denied` status mappings and the `401 step_up_required` mapping
retain their exact `not_applied` marker.

One random operation key and its exact stage, approval and apply bindings stay in mounted page memory. Each POST has
one absolute five-second browser allowance from before fetch through headers and bounded body completion; the three
phases do not share one five-second journey allowance. Each native host request keeps its existing three-second
deadline. A transport failure, timeout or malformed response is phase-specific uncertainty. No phase is retried
automatically. An explicit retry resends only that exact phase payload while current Security advice allows it; a
later refusal or expired approval cannot settle earlier uncertainty. Admitted staging clears the password payload.
Only the original validated apply receipt confirms completion. A confirmed replacement retires the session and the
page offers sign-in with the new password; if that does not work, the existing account-recovery path remains available.
When current advice requires step-up, the page goes to `/step-up?return_to=%2Fsecurity` before sending any
credential-effect request. No password is put in a URL.

Page departure or private-authority retirement captures only the most advanced interrupted phase and whether an
apply receipt was confirmed. Passwords, proof, bindings, references, keys and the former identity are cleared. This
generic history stays in mounted memory through cached-page restoration and cannot be settled by a fresh Security
read. It offers sign-in and account recovery; a fresh password form appears only after explicit acknowledgement of
an earlier unknown result and a current allowed Security review. Exact retry is unavailable after the original
attempt is retired. Review current Security performs no command: it reuses the existing Security page and
password-requirements reads (two Auth reads), current account-identity read, and one bounded first page each for
clients and consents, plus authenticator status (six reads total). It performs no inventory scan or per-row
authority reads. The existing single Stay/Leave decision remains the only departure choice.

Mounted return history keeps only the most advanced interrupted phase and whether an apply receipt was observed; read Retry preserves that history, while fresh work requires explicit acknowledgement and current native advice.

## Review sessions and devices

Session rows use the shared item list. A local browser and system map formats recognized user agents as a device.
Unrecognized values show a localized unknown-device label, and user agents are never sent elsewhere. The muted
description contains the app name and signed-in and expiry dates formatted for the page locale and time zone. A
response `client_display_name` is used when present; `login` maps to the localized REZICS account name,
`rezics-website` maps to REZICS, and other client ids remain muted monospace. The current session appears first and is
marked This device. Each row offers Sign out with an accessible name containing its device. Signing out asks for
confirmation. An accepted response for another session triggers a current inventory read. If passkeys are
unavailable in that response, both the checkup and the list drop the earlier observation. An accepted
current-session revocation clears private page data and requires sign-in.

Named REZICS Library rows use the optional `device` projection with `name` and `scopes`.
[Personal agent sessions](sign-in.md#approve-a-device) also require their approved `lifetime`.
Display the host-supplied name as isolated text beside a session reference that the user can compare with
the host’s status. Compare namesakes even when their creation times coincide. Carry the same reference
through permission review and sign-out. Each agent session shows the application, approved duration and
current expiry. Extended access also shows the last possible renewal deadline. Sign-out stops future requests
from the selected session. Copies already received remain with the host. Confirm that a connection has
ended only after acknowledgement and a complete inventory read showing that session absent.

The expandable list shows each permission and raw scope. A reviewed removal holds the shared Security operation and sends the
current viewer session, target session, reviewed scopes and retained scopes to
[`/device/reduce`](../../services/auth/device-authorization.md#registration-and-exchange). Update the list only on an exact
acknowledgement. Return focus to the selected device’s permission control and show the result there.
A lost or malformed response requires an explicit reload. Sign out removes the last permission
by ending that session. The page never receives a grant ID, access token or refresh credential.

In a named Library connection, keep the [game diagnostics and extension reporting details](sign-in.md#approve-a-device)
visible beside each requested scope in the expanded list and removal review. Remove `launcher:observe` to
stop future game diagnostics from that session while keeping `launcher:report`. Turning off sharing in
Library keeps the account permission. Neither choice erases observations REZICS already received.

Show each device and its own sign-out action before the group actions. **Sign out everywhere** includes
this browser and connected Vault devices. Encrypted local copies remain. **Sign out other sessions**
keeps this browser signed in, even when the displayed list shows only one other session. Both reviews
require the Security page's complete session window and native action advice. Repeat the verified account
or its ID in the group review. Use the same device and client labels in the list and single-session review.
After an acknowledged all-session sign-out, clear private data and offer sign-in back to Security.
Keep an interrupted sign-out unconfirmed across the next session read.

The review for **Sign out other sessions** holds the shared Security operation boundary and binds the
exact account and current session in memory.
Step-up returns to Security for a new review. The BFF checks the same account and session through the native
Security page before sending one `POST /sessions/revoke-others` with `{ current_session_id }`. An exact
`{ revoked_count }` confirms the number of other active sessions ended, including zero. A fresh private Security
read refreshes the displayed list after acknowledgement or an uncertain result, under the original
account and session. A lost or malformed reply remains unknown even if the current list contains only this device. An unavailable or truncated result cannot establish absence.

## Enroll and manage passkeys

Each passkey shows its name, creation date and last use in the page locale and time zone.
When [two labels match](https://storybook.rezics.dev/account/?path=/story/pages-account-account-security--unnamed-passkeys),
including the unnamed fallback, compare the [record IDs](../../packages/ui/docs/identity.md#identifiers) in the
current inventory. A short reference beside the name distinguishes the rows even if their creation times
print in the same minute. Repeat it in action names, removal review and fresh readback. Escape cancels an
unsent rename or removal review and returns focus to its trigger. These references use only the account's
existing bounded projection. Commands still use the exact row ID. WebAuthn credential material stays private.

The add form has an optional name that defaults to the browser and system. Adding sends
`POST /passkeys/register/options` with `{}`, runs the browser ceremony, then sends `POST /passkeys/register` with
`{ response, name? }`; the 201 body `{ id, name, created_at }` acknowledges creation, then the native page is refreshed before target actions resume. Removing
asks for confirmation and sends the existing `POST /passkeys/remove` with `{ id }` after the shared bounded
current-account check. Native success revokes all sessions: the page clears private data and requires sign-in. Native
last-credential advice is explicit in the current inventory. Removal refusal returns the fixed
`credential_effect_denied/not_applied` envelope; its generic 409 can also report a stale selected effect, so the BFF
does not classify 409 alone or that shared envelope as proof that this was the last interactive credential.
Registration and removal are credential changes: a 401
`step_up_required` sends the person to `/step-up?return_to=%2Fsecurity`. A dismissed browser prompt is silent. Where the browser has no WebAuthn, saved passkeys and their native removal advice remain visible; only creation is unavailable. A failed inventory shows an alert in its section, never an empty-list claim.

Enrollment preparation and acknowledgement use the shared closed formulas in
[passkey response formulas](../../packages/auth-contract/src/passkey-enrollment-response-bounds.ts). The [issuer](../../services/auth/sign-in.md#rename-or-register-a-passkey) defines
supported options. Each options POST keeps `{}`, same-origin cookies, no-store,
redirect rejection and its own five-second lifetime through actual streamed success/error bytes and fatal UTF-8/JSON
decoding, with effective caller cancellation even when transport ignores abort. Preparation issues a challenge;
it is never cached, retried or shared with cached sign-in options. Invalid or excess preparation never opens a prompt.
The existing one registration POST has one five-second lifetime through its bounded 201/error body. The exact native
ID/name/date acknowledgement is validated before confirmation; native null names become the same empty display
label as Security inventory, without substituting the requested/default name. The saved ID remains exact.
Only native `not_applied` refusal or the native pre-dispatch rate-limiter response establishes no effect; HTTP status,
malformed data, overflow, cancellation after dispatch and lost responses alone remain unknown. Observer exceptions
cannot alter dispatch bookkeeping. Before dispatch, cancellation retires preparation or the browser prompt.
The seven supported transport spellings include native absent/empty defaults; other historical/unconfigured producer
values remain unavailable rather than being silently stripped. Formula maxima include escaped labels and all 32
excluded credentials. These byte bounds add parsing only: no inventory refresh, native currentness check or replay.

Registration uses the existing five-second issuer deadline through response-body completion; an uncertain acknowledgement holds the page operation boundary until an account-bound native passkey refresh and explicit review, never infers success from names or WebAuthn IDs, and never replays the ceremony or registration POST.

Passkey history follows the mounted lifetime. Check current and Finish review remain separate actions; neither
settles enrollment. Current rows/actions require native advice and bounded inventory. The issuer supplies completeness with every list. Names and WebAuthn IDs never identify native rows. An acknowledged
registration remains acknowledged if later session readback fails, without restoring private details or navigation.

Security entry, cached return and page Retry each make one existing bounded native Security read (64 sessions and 32
passkeys). Deliberate registration uses the admitted advice, one bounded options call, one browser ceremony, one
bounded register command and, after acknowledgement, one bounded native Security readback before actions return.
Check current makes one bounded registration review read; Finish review makes one bounded Security read. These paths
keep the existing native preflight, issuer deadline and readback. Dismissal, Finish review itself, focus, locale changes
and cached return history make no command; there is no inventory scan, polling, per-row authority loop or replay.

A lost or 503 mutation response retains only the account, operation kind and exact target id in page memory and
shows an unknown result. It never sends an automatic duplicate. An explicit check reads current native authority
and the own session/passkey inventory with no-store, using the fixed request cookie, then rechecks authority.
Malformed inventories and explicitly truncated native windows cannot prove a target absent. Reconciliation reads the native page and replaces target advice; a complete window at capacity can prove absence. A present target enables an
explicit retry with a new confirmation and normal native checks. A denied or ended session clears private rows;
sign-in is the remedy and does not establish that the action succeeded. No operation target is persisted.

Passkey label rename uses the native own-human `/passkeys/rename` command, bound to the reviewed account and
exact credential ID. Its single five-second send includes bounded acknowledgement receiving. Unknown sends offer
a deliberate current-label read, without replay or an assertion that the earlier command completed. The shared
Security operation boundary prevents concurrent writes; browser restoration retains only generic uncertainty.

## Inventory size and freshness

The native Security page exposes bounded first windows (64 sessions, 32 passkeys) with explicit truncation, rather than adding cursor navigation; WebAuthn support gates creation only.

Native `GET /security-page` accepts no account selector or query. The existing human proof and issuance boundary
revalidate account, exact session, epoch, client and scopes around composition. Each ready section supplies `rows`,
`limit` and `truncated`; a dependency or malformed native row makes that section `unavailable`. Session rows include
`revoke` advice, passkey rows `remove`, and page actions describe password change and passkey registration. Advice
observes the existing freshness, own-human, capacity and last-interactive-credential guards. Credential advice also
requires the session's `account:manage` scope. A Security step-up with a password or passkey requests that single
scope from the existing first-party management client. Commands recheck native authorization at submission.
Registration retains its existing
before/after session checks. Accepted other-session revocation refreshes advice automatically; uncertain responses
still require explicit reconciliation. Current-session revocation uses the existing native cookie clearing and `/login` remedy.

The two owner/id index seeks read at most 65 session rows and 33 passkey rows (one sentinel each), plus one password
presence row: at most 99 composition rows and 64 bounded client-label lookups plus the sentinel lookup. Existing
fixed human-proof/issuance revalidation runs around this finite composition; there is no request loop or runtime
price dispatch. Expired sessions within the bounded window are omitted; a missing current row is unavailable.

The page heading has the same space below it as the sections have between them.

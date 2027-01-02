# Create, manage or rename an account

[Auth pages](README.md) · [`organization-create-page`](src/organization-create-page.tsx) · [`organization-membership`](src/organization-membership.ts) · [`account-rename`](src/account-rename.ts)

Organization membership and rename both require a fresh check of the selected account. [Native management](../../services/auth/management.md) owns authorization and the original operation receipt.

## Create organization

Protect nonblank handles and unresolved creation with Stay/Leave and an unload warning; current refusal or loss of session authority retires controls but preserves the earlier unknown attempt and its departure protection. Only a known first mounted refusal releases its continuation; restored hints are conservatively unresolved, regardless of their submitted marker.

`/organizations/new` reads the current session and asks for one handle, using sign-up's lowercase 3–64 ASCII
claim rule. Explain first ownership before submission. Show the full personal account ID for the proposed
owner, the requester while waiting or returning, and the confirmed owner on a private receipt. A separate
link opens `/security` in a new tab without an opener or request details. Compare the signed-in account
there without leaving the draft or changing which session must authorize creation. Keep the handle beside
the request status during a send. Unavailable entry offers read-only Retry. Auth retains the organizations exposure gate, fresh-human
proof, exact scope, approval resolution, preparation, uniqueness and native workflow/CAS authority. Success names
`@<handle>` and links to membership only when the native opaque account ID passes the destination's existing
validator; Security remains the fallback. Each deliberate submission preserves the original account/client/profile,
normalized handle, operation key and exact pending descriptor, including the monotone submitted marker before
execution. A refused persistence write sends no execution. Step-up returns for separate deliberate confirmation.

Reuse the installed shared Access approval contract, close organization execution to the actual native
`{ accountId }` result, and retain deliberate execution recovery with generic acknowledgement separate from private
current-read custody. Approval is `{ reference, expiresAt }`: reference is opaque sealed ASCII
base64url body, dot and 43-character MAC, at most 4,096 units; expiry is canonical ISO, at most 27 ASCII units,
and must still be usable before execution. Its producer JSON byte formula is `31 + 4096 + 27 = 4154`.
Execution is exactly one nonempty accountId (at most 4,096 UTF-16 units); worst-case escaping gives
`16 + 6 × 4096 = 24592` bytes, without inventing handle or operation-binding result fields.
Each body is byte-counted by installed `readJsonBounded` before fatal UTF-8 decoding and JSON parsing, independently
of absent or dishonest Content-Length. The closed native errors are `{ error, effect_status: "not_applied" }`:
`step_up_required`/401, `platform_closed`/403, and `account_operation_denied`/400,401,403,409,413,415,503.
The only other supported error is `{ error: "unavailable" }`/503; their maximum closed skeleton is 69 bytes.
Unknown fields, malformed replies, overflow, invalid UTF-8 and lost/stalled replies cannot acknowledge work. After possible execution they preserve unknown history; later refusals cannot erase it.

Each POST keeps its own five-second headers-and-body lifetime, including cancellation-ignoring transports, with
same-origin credentials, no-store and redirect refusal. Page lifetime cancellation reaches existing session reads
and both command phases without an aggregate deadline or new probes. Entry reads session once; each deliberate
command then performs session/approval/execution/final-session: four requests, five with entry. Only the supported
unavailable approval permits one same-body retry (six with entry). Execution never automatically retries, reuses
approval or renews it. Each deliberate same-command retry costs four requests, or five with approval retry.
Read Retry/restoration cost one session read and zero commands; focus/dismissal/locale cost zero. There is no lookup
or scan.

The mounted page adopts only a valid current original execution acknowledgement before awaiting final session
observation. It stays busy, clears the form and ends this send; approval alone proves no creation. An unchanged
account/client/scopes proof on both reads admits the private success handle and membership destination, using the
existing membership-ID validator or Security fallback. Failed, signed-out, changed-session or replaced-descriptor
final reads remove private operands and navigation while preserving generic acknowledgement. Adoption cleanup
compares the owned marker, key and draft, so final-read replacement storage survives.

Check the signed-in account first. This read cannot settle unknown execution, restore private details after
acknowledgement or reopen acknowledged work. Only the explicit retry control resends an unresolved request
with its original handle and key. Enter in the locked handle cannot resend it. Hiding the explanation keeps
the unresolved status visible.
Fresh documents use exact continuations and assert no historical acknowledgement. A retired reply stays unknown, and only acknowledgement of that original operation settles it.
No created-account lookup or persistent completion record is added. Generic history dismissal survives mounted
read Retry/cached return; new acknowledgement reappears as new evidence. Dismissal cannot undo, confirm or authorize
work, remove a marker or release unknown-send exclusion. There is no create-another action here.

Both creation pages retire callbacks on departure/restoration/session replacement and retain original retry operands.
Automated review keeps its exact selected operator. Leaving neither clears unknown work nor reverses creation;
uncertain recovery always requires deliberate confirmation.

## Organization membership

`/organizations/members` reads a dedicated native page bound to the current viewer and organization. Each page shows
at most 20 rows from a bounded candidate seek. The organization name, handle and viewer handle come from the
admitted page, including on later pages where the viewer has no row. Current owners can open
[organization apps](developers.md#choose-a-publisher) from this page. The link carries the exact organization
into the developer console, which checks access independently. Keep the handle beside the member name through
review. Use a short copyable reference for unavailable or ambiguous members without a handle. The viewer's current role and the
page's native per-action advice control which choices are shown. Members never see the owner editor; self-leave appears only when its native advice
allows it, otherwise its absence is explained. A last-owner observation disables the affected owner action with an
explanation. Roster unavailability is displayed separately from a ready empty page, including an empty page with
another page offered. The page reports only its local holder count, never a total. Previous, Next, Reload current
and deliberate First page each use one bounded read after preparation. Opaque cursor spelling and server order
are preserved. Only successful reads move navigation: Next pushes the former target, Previous pops once, Reload
keeps history, and First page clears history only on acceptance. Failed reads retain the exact requested target
for Retry and offer explicit First page. History retains at most 32 targets, never row DTOs; at its oldest retained
target Previous is unavailable and First page remains deliberate. No cursors or rows enter storage, URLs or generic
return history. Private retirement clears identities, rows and cursor history synchronously; navigation uses the
existing lifetime to reject delayed replies. Showing the identities adds no reads.

The exported browser membership read uses `privateAuthRead` with one five-second allowance through
BFF completion, forwarding its effective signal through the installed server-function options. An already-aborted
caller makes zero calls; timeout, cancellation and transport rejection become the existing unavailable result.
The same effective signal covers native session preflight, page headers and both streamed bodies; neither leg renews it. The native page service deadline remains eight seconds. The route aborts local read ownership
on lifetime replacement, private retirement and unmount, retaining generation checks for transports that ignore
abort. Timeout retains the exact organization, initiating account and failed opaque target for deliberate Retry;
only an accepted replacement commits cursor history. This adds no requests, commands or automatic retry and
makes no claim that a dispatched command was cancelled.

The [response bounds](../../packages/auth-contract/src/membership-response-bounds.ts) include JSON punctuation,
keys, the largest permitted variants and ASCII UUIDs. The two organization labels and viewer handle each allow
up to 256 UTF-16 units. An overlong header label is unavailable. Each row has two
36-character UUID fields and two nullable 256-UTF-16-unit labels; the cursor is 4,096 units.
Native viewer proof identity remains opaque up to the established 1,024-unit session ceiling;
browser selection still requires UUID identity and exact viewer matching. Six bytes per unit
covers worst-case escaping. No label is truncated. Actual bytes, including error bodies, are
counted before JSON parsing regardless of Content-Length. The selected read keeps its exact
POST and result mapping under one five-second whole-call lifetime and installed cancellation.
Refusal adds zero command effects, point reads or implicit retries.

## Verify a selected member

The browser sends only the organization and cursor to Auth. Auth binds the fresh human management proof to the
dedicated Kernel page source. The roster and its action advice are observations only. Before a selected change, the
existing exact member read still supplies reservation/version metadata, then native approval, command authorization,
retry identity and reconciliation remain in force. A stale page cannot authorize a write; after command completion
the route reads the page again so current roles and advice replace old controls. An unavailable dependency never
becomes an empty roster.

Use the current roster to distinguish members who have no handle and share a name or have no name.
Keep the same short account reference on the row, its actions and the matching confirmation.
A recovered command can show a member label only from a matching account on the current authorized page.

Leaving or changing organizations ends pending browser continuations before they can install a review or start
another request. An already dispatched change continues independently; its stored command, exact operands and
original key remain available for explicit confirmation and native reconciliation.

A determinate refusal retains an unsent exact review only while refreshed roster advice and the selected reservation
still admit it. A refused credential attempt does not establish a session: the route rereads the current session and
keeps that review only for its original actor and management profile. Session loss or replacement, refused roster
admission and private retirement hide it. Successful same-actor reauthentication clears credentials, resets confirmation
and reloads roster advice under the installed lifetime; confirmation and submit remain deliberate. It never executes
or replaces an unresolved command.

Membership departure, all page navigation and reload offer Stay/Leave for changed input or unresolved work; Stay preserves the exact review and focus, Leave discards unsent input while retaining dispatched command identity, and authority loss retires private details while keeping the generic unknown and its guard. Restore exact details only after the initiating account explicitly rereads current page advice and the selected reservation. One read-only recovery review is capped at four native requests (session, page session, page, selected member); exact retry rechecks session and selected member before one execute. Reauthentication remains in-page and secrets remain ephemeral.

## Change a membership

Approval and execution use the shared bounded account-operation POST receiver, with separate
closed membership parsers and one five-second headers/body allowance per existing POST. Approval's byte
ceiling is `JSON.stringify({ reference: '', expiresAt: '' }).length + 6 × (4,096 + 27)`;
execution's is `JSON.stringify({ accountId: '' }).length + 6 × 4,096`. These cover opaque native
identifiers, supported locator spelling, canonical extended-year ISO dates and JSON escaping;
stored command and roster bounds stay separate. Errors use the shared closed error/effect ceiling.
Only exact selected-member acknowledgement proves this command's success. Closed native
status/error/not-applied refusals describe only this dispatch; malformed, excess, timed-out or
wrong-member execution output remains unknown. Earlier unknown remains independent of a refused exact
retry or later acknowledgement. A replaced stored review cannot be overwritten during approval or
cleared by the original result. Fresh authentication uses the sign-in owner's fixed-profile receiver,
then the existing session observation, resets confirmation and never dispatches membership.

Mounted membership return keeps the first generic unknown and the latest local interruption or native result,
at most two classifications, independently of current membership. A native acknowledgement is recorded before
readback and survives an unavailable or subsequently changed membership. Matching state, absence and later native
refusal or acknowledgement never erase an earlier unknown. Dismiss history hides presentation only; exact stored
continuations and their native retry gates are unchanged. Ordinary fresh documents make no mounted-history claim.

The maximum canonical membership command descriptor is 49,470 UTF-16 code units, using 36-unit UUIDs, a
32-hex operation key, the longest role and boolean spellings, and both 4,096-code-unit optional text fields escaped
as NULs; reads reject excess input before parsing and leave it stored, while writers use the same ceiling. This adds
no native calls or native cost.

Authority retirement closes callbacks before a synchronous React commit removes roster identity, exact review,
confirmation and authentication inputs from the DOM, including before a cached page snapshot. A retained unknown
uses only the installed exact continuation. Return and visible read Retry create fresh read generations; released
older reads cannot repopulate private content. Current membership has its own heading and read-only refresh.
Stay preserves a current review; Leave discards an unsent review and retains a dispatched marker.

One ordinary entry, restored ordinary page, page transition or explicit refresh uses at most three native requests: route session,
page preparation session and one bounded page (up to 20 holders). An unresolved restored document reads only the
route session until explicit review. A mounted known acknowledgement adds at most one selected-member read to
ordinary refresh (four calls total), retaining the original submitted marker until its existing observed-close rule
allows clearing it. One explicit recovery review still uses at most four native requests: session,
page preparation session, bounded page and selected membership. Selection adds one selected-member point read.
A fresh submit uses session, selected-member preparation, approval and execute (four), then selected readback and
page preparation/session plus page (three); exact retry uses session, selected-member preparation and execute
(three), then those same three observation requests. Successful reauthentication uses sign-in and session (two), followed by
the existing explicit review. Failed unsent reauthentication adds one current-session observation to distinguish a
refused credential from lost authority (at most three requests). Local history, retirement, dismissal and focus add zero calls; there is no scan,
refill, polling, per-row authorization or automatic command on restoration, Retry or locale change.

## Rename account

Rename review belongs to the mounted page and native source. Only a closed native acknowledgement bound to the
original account settles its command. Current desired-handle equality never establishes which execution changed it.
Acknowledgement survives failed/changed readback and retirement during observation; its generic mounted notice
allows explicit current review without another command. Unknown work retains its original key and descriptor after
conflict, refusal or account replacement. New input cannot replace it; another viewer cannot review or retry it.
No outcome history is persisted in storage, URLs, cookies or browser history. Reload without a retained descriptor
makes no historical claim.

## Confirm a rename and check its result

Rename uses the public approval/execution DTOs and byte allowances in
[`account-operation-response-bounds.ts`](../../packages/auth-contract/src/account-operation-response-bounds.ts). Approval is exactly `{reference,expiresAt}`: Access `workflow-approvals`
seals a base64url body plus a 43-character SHA-256 MAC separated by a dot; the browser keeps references opaque and
passes supported historical forms through unchanged. Native unseal and execute text admission cap references at
4,096 UTF-16 units. Expiry is the producer's canonical `Date.toISOString()` (at most 27 ASCII bytes, including
extended years) and must still be future before execute. The allowance is the closed empty-string JSON skeleton
plus `6 × 4096 + 27`, covering worst-case JSON escaping. References are never assumed UUIDs or parsed for their
internal structure. Only reference and expiry stay in authorized live memory; locally expired references require
deliberate approval again for the same descriptor.

Native rename workflow and replay return exactly `{accountId}`. Its allowance is the closed empty-string skeleton
plus `6 * 4096` bytes, covering worst-case escaping of legal opaque IDs, including lone surrogates. Browser equality
binds it to the original account. Registration `expired`/error objects, extra fields, missing/mismatched IDs and
unreadable projections cannot acknowledge rename. An incompatible native completion projects `{error:'unavailable'}`
with 503, without `not_applied`. Invalid approval projection cannot authorize execute. Other operation shapes stay
unchanged. The fixed error allowance is the maximum serialized length of the closed
`{error:'account_operation_denied',effect_status:'not_applied'}` and
`{error:'step_up_required',effect_status:'not_applied'}` envelopes. The former supports native
400/401/403/409/413/415/503, the latter only 401. Only admitted refusal with existing 401/403/409 handling can reset
an initially unsent command; no later refusal or current conflict erases an earlier unknown execution.

Each approval and execution POST independently retains its existing five-second lifetime through headers and body,
including abort-ignoring transports. Actual bytes pass `readJsonBounded` before fatal UTF-8 decoding and JSON parsing;
Content-Length cannot raise a limit. Malformed/excess/stalled replies are unavailable before execution and unknown
after dispatch. Retirement releases the wait, prevents installing approval or starting the next stage, and cannot
undo native work. The submitted marker is installed at the actual send boundary. Approval resolution, fresh human
proof, exact expectedHandle, management profile, Access preparation, native context deadline and workflow CAS/replay
remain authoritative. The follow-up reads only the original visit's current page. It repeats no command.

Refused, signed-out and management-auth-required review hides private labels and controls immediately while generic
history remains. Same-account step-up uses the existing exact continuation and requires current advice and separate
confirmation on return. Restoration never reconstructs references or credentials. Stay/Leave is one decision:
Stay preserves review/focus; Leave retires callbacks and private cached DOM while retaining unknown history and its
descriptor. Known unsent drafts can be discarded. Focus, locale changes and cached return never retry commands.

Rename-page retains `RENAME_PAGE_MAX_RESPONSE_BYTES`, independent of scope catalogues. SessionProof `securityId`
allows nonempty opaque IDs up to 1,024 UTF-16 units. The bound includes closed keys/punctuation, two worst-case
escaped identities, a 43-character visit tag, nullable ASCII handle64, exact management client and scope, safe-integer epoch and time,
the [three-entry authentication array](../../packages/auth-contract/src/rename-response-bounds.ts) and up to eight rename actions with UUID36 resource IDs and signed safe-integer routes.
Retained actions force both account copies to UUID36; the allowance takes the larger compatible case. Oversized
projected IDs return unavailable without truncation. Each existing read has its five-second body-inclusive lifetime;
native proof revalidation and the three-second native page deadline remain. The preceding common `/session` reader
uses `AUTH_SECURITY_SCOPE_CONFIGURATION` independently, not the rename-page allowance.

The retained command keeps its compatible 4,096-unit opaque account-ID ceiling. Its raw UTF-16 allowance remains
`129 + 2 * 6 * 4096 + 32 + 2 * 64 = 49441`: closed skeleton, two escaped ID copies, generated hex32 key and two
ASCII64 handles (a maximum string exceeds null). Raw excess is refused before parsing/copying; canonical writing
uses the same fields/bound and excludes credentials and references. Absent, valid and refused storage are distinct.
Malformed, excessive, unknown-field or unreadable bytes stay untouched. Refusal/replacement before any later browser
stage leaves review read-only. Cleanup requires the exact original descriptor and submitted marker; unconditional
clear does nothing. Failed writes still permit the exact live send/retry but cannot authorize a handoff. Current
read Retry cannot repair storage or erase unknown work. No storage, modal or queue is added.

`nativeRenameSource` current review costs one `GET /session` plus one cookie-authenticated rename-page POST.
Entry, cached return and read Retry cost two requests and zero commands. A fresh turn costs up to five
requests, including that preflight pair, one approval, one execution and one status read. An exact live-reference
retry costs up to four. Renewal after expiry adds one. After acknowledgement, a lost execution reply or a
supported conflict, the same [issuer page](../../services/auth/management.md#review-and-acknowledge-a-rename)
checks the preflight visit before reading the handle. A wait instruction, denial or failed read adds no probe.
Current information never acknowledges an unknown rename. Only deliberate confirmation can resend it.
Authentication retains its existing sign-in/session costs and sends no rename command on return.

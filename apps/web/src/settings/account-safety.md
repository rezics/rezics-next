# Manage accounts and reach Auth safely

[Settings](README.md)

Keep the signed-in caller distinct from a managed account. Confirm the selected
account again after a session replacement. [Applications](verification.md) and
[public Profile edits](profile.md) have their own admission and recovery rules.

## Account safety

On a managed selection, the in-page **All your accounts** link keeps the directory query. Show the website
sign-in separately from the managed identity. Only match a disclosed member on the current page to the
viewer when both account IDs agree with the session. Fall back to the viewer's own reference when no
handle is available. The organization role describes membership. The profile retry checks editing access
only. The organization refresh rereads the detail, feeds and management permissions. Keep the organization
name and handle or reference on deletion review, with the website sign-in beside it. REZICS Account
checks its own sign-in and asks for confirmation there.

Managed detail captures Retry-After at response receipt in its immutable viewer/target reader. The longest observed
endpoint deadline guards every new detail read, including captured callbacks, feed recovery, first-page restart and
whole-detail refresh. Already admitted sibling responses may settle without shortening that wait. Expiry only enables
deliberate controls; it never dispatches. Missing or malformed headers add no delay. Failed first-page reads retain a
cursor-free recovery request, and blocked controls preserve failure feedback, retained pages and native action advice.
Directory navigation and direct detail selection use the native observations described below; detail response-wait recovery remains with its existing reader.

While the session is unavailable, any requested account selection shows only its Back link; invalid and valid selections share that view.

The managed directory retains one successful page of at most 20 rows per feed; Next replaces only that feed
and the first duplicate identity within the native page wins. A failed cursor-free restart retries
cursor-free, while Retry-After keeps either recovery action unavailable until its original deadline.
Successful replacement focuses that feed's heading. Credential, viewer or client replacement retires both
feeds before late callbacks can install.

A session credential replacement, including a CSRF token change, retires both feeds before late callbacks
can install, and the replacement reader reads once. A retired session observation is replaced only by a
fresh observation that matches the current session, so an unavailable session keeps the retired reader
without re-creating it.

The directory captures Retry-After once at response observation as an absolute endpoint deadline. The longest
outstanding deadline guards both feeds, first-page recovery and whole refresh, including captured callbacks. An
already admitted sibling may settle under its current reader generation without shortening the wait. Blocked
actions preserve the exact failed request, page and feedback; expiry only enables deliberate actions. One
presentation timer serves all directory controls, and reattachment never restarts the delay. Retirement clears
the observation with the private pages; detail, Auth and independent Settings endpoints remain independent.

Directory Refresh is a separate deliberate cursor-free action; Retry preserves the failed feed request,
and both obey the longest response deadline. A successful Refresh resets both feed coordinates; a failed
Refresh retains usable pages and coordinates for deliberate recovery.

Managed action reads publish their response-time Retry-After deadline in the viewer/target snapshot. The recovery
control uses that same absolute deadline after reattachment; expiry enables deliberate retry only.

Managed-detail identity, role, operator and target characteristics follow the latest admitted read.
An older sibling may settle its selected feed page and loading state without replacing newer shared detail or
navigation observations, including when that older feed fails. Native restrictions still withdraw proof and invalidate sibling reads.

Directory identities, membership roles and responsibility holds supply no detail admission. Settings
consumes the native current-viewer and per-row navigation observations: only admitted disclosed rows link to
detail. A direct selection reads the native management endpoint without fetching the directory; that
endpoint independently enforces current viewer and target authorization. The installed client declarations
are published only by the official Kernel emitter.

The isolated inventory reader retains one page per feed, exact failed requests, deadlines and eight predecessor
coordinates while hidden. Session, credential or client replacement retires that reader. Keyboard return restores
the originating admitted row or its feed heading when absent. A newer cross-feed observation retires older
navigation admission while retaining each feed’s bounded rows and exact recovery coordinates.

## Personal Account handoff

Use **Settings → Account** to compare the signed-in website account with the one shown by REZICS Account
before confirming a change. The website identity appears again beside deletion because the heading may have
scrolled away. Auth independently establishes the account and confirms the operation. The Security, handle and
deletion links contain only fixed issuer paths. If the trusted issuer is unavailable, show the failure once
and keep website sign-out independent.

A first handle uses the same admitted destination as a change. The 30-day redirect applies only to a former
handle. **Check handle again** refreshes the session and rereads the profile and viewer actions. While checking,
clear the old handle and destination together. A refusal, failed read or wait leaves the other account actions
available. Where the session cannot supply a sign-out token, use the single session recovery control before
requesting handle access. Sign-out remains a website POST with ordinary browser redirect. Reload checks the session
without repeating the POST.

The [Account handoff story](../stories/account/settings/account-identity.interaction.tsx) uses the installed
Settings route and fictional current-account responses. The preview shows the handoff destination and returns to
the triggering control. The [sign-out recovery interaction](../stories/account/settings/installed-settings-recovery.stories.tsx)
captures the prepared form and checks both results without a second POST. If the same member remains,
Sign out becomes available again. If the session has ended, remove the member controls and show the
current Website status, a sign-in link back to the selected section and the browser's local preferences.
The [Settings examples](../../.storybook/coverage/accounts.md#settings) stop before following that link.

A retired managed observation may leave its rendered card visible until React removes it, but every Account
destination and recovery callback is synchronously fenced by that original observation; only a newly
established session context restores actions.

Account rename server setup, native result consumption and serialization faults return the same plain
AccountRenameResult envelope. Framework redirects and not-found still throw. Private no-store is set
whenever the response helper loaded.

Session preparation for the rename read uses the existing ten-second managed deadline; timeout neither
cancels the lookup nor enables rename. Profile and viewerActions remain the two exact current reads.

Mixed native failures in one envelope present unavailable before denied before failed, keep the longest
Retry-After, and never leave a previously available destination clickable.

A valid Account or shell sign-out POST can leave without a draft warning. This exception applies to one
document departure. A failed submission, deliberate recovery or new interaction clears it. If the document
stays open, normal navigation still reviews unresolved drafts and never resubmits the POST.

Sign-out recovery bounds the existing session query with that same deadline. Timeout keeps original
uncertainty visible, unlocks only the deliberate Reload, and never submits sign-out or treats a late session
as idle for an obsolete viewer.

Use the retained directory and native management GET for selection.
Exercise serialization, viewer changes, keyboard return, a non-cooperative
session read and a late completion for a previous viewer. Verify the actual
destination through the signed-in route independently of isolated fixtures.

Embedded inventory, detail, action-entry and rename-entry reads use a ten-second deadline including response
bodies, composed with caller cancellation; timeout releases pending state into the existing localized retry
views, and only deliberate recovery rechecks the current account. Independent feeds retain valid cursors and
usable pages on transient failure; session retirement discards late replies. Cancellation never proves that
a dispatched command had no effect and never replays a mutation.

### Connect my assistant

Open **Settings → Account → Connect my assistant** or use **Find a setting**. To ask one question
about a selection, review and use **Copy prompt** in the [exchange](../ai/model-exchange.tsx).
Pasting that prompt shares its contents without granting account access.

Choose a **Read-only task** to see the access it would request. Settings starts with memo search and
keeps your choice only while the panel is mounted. Each [example](../../../../packages/client/src/agent-starts.ts)
requests one read permission. Check its full reach before you proceed. For instance, **Review a year of reading**
requests reading records across all years, including private journals and saved places.

Follow the [personal agent setup guide](../../../../examples/agents/personal.md) to install the host and
set `REZICS_AGENT_SESSION` to a private file path on a trusted computer. Use **Copy commands** or copy both lines
manually. Run them in the same POSIX shell. Enter only the code you requested, at the REZICS Account
address shown by your terminal. Never share it. Check the account, host, permissions and duration before approving.
Use [Limit tools and inputs](../../../../examples/agents/approval.md) to restrict the host to the suggested
tool and the exact inputs you reviewed. The host can send results to a model. You can review activity in
the host's private log when enabled.

**Manage agent connections** opens **Security → Devices and sessions**. Match the account and session ID
from `rezics-agent status` because names can repeat. Remove a permission or sign out that session, even
when using another device. Website sign-out leaves the separate agent connection in place. Disconnecting
stops new requests. The host may keep copies it already received.

The [Settings story](../stories/account/settings/settings-page.stories.tsx) uses the existing Account preview
to show the exact destination and return focus. The Security and Handbook links never carry a viewer,
credential or approval code. The website does not collect a code, start a connection or report its status.

### Cost: account destination reads

- Touches: session preparation as in verification, then two exact-account reads in parallel: private `GET /v1/accounts/{accountId}/profile` and `POST /v1/viewerActions` for `{ type: "access.account", id }`. Nested Accounts work is the full-key editable profile statement plus at most one Content avatar-summary composition, and one viewer-actions observation for that exact resource.
- Bound: constant Settings requests per reload. Ten-second deadline covers preparation and both bodies independently of verification, sign-out and Auth pages. Mixed native faults keep the longest Retry-After and never leave a previous destination clickable.
- Growth check: Access documents the private profile GET as one `account_pkey` seek whose unrelated-account population does not change the bound; `test/access/growth-account-handle-read.test.ts` “public profile by handle stays bounded as accounts and handle claims grow” is the public handle path, not this private GET. Examined-row evidence for the private editable GET as unrelated accounts grow is unavailable. Viewer-actions uses `test/access/growth-viewer-actions.test.ts` “viewer actions keep bounded work for mixed types and every outcome over independent growth axes”.

### Cost: Auth-owned safety navigation

- Touches: Settings builds `/`, `/developers`, `/security`, `/security#devices`, `/account/rename` and `/account/delete` only from the trusted issuer origin. It does not read `GET /security-page`, passkeys, sessions or consent, and supplies no account, scope, approval or return target.
- Bound: constant URL construction. Rename availability still requires the current native `account:update` observation plus the configured issuer route.
- Growth check: Auth `test/growth-pages-reads.test.ts` measures consent and sessions GETs, not these Settings handoff URLs. Native Auth page examined work is not consumed and is unavailable as Settings nested evidence.

### Cost: sign-out recovery

- Touches: ordinary `POST /auth/sign-out` with the captured CSRF token. Deliberate Reload rereads the current website session under the same ten-second deadline.
- Bound: one in-page attempt; timeout unlocks only Reload and never resubmits. Viewer replacement fences the form and destination links before late session completion.
- Growth check: Auth session-list growth is not this POST. Examined-row evidence for website sign-out as unrelated session history grows is unavailable here.

### Cost: account-safety consumer recovery

- Touches: one rename region keeps one loading snapshot, the current context or bounded failures, and one absolute Retry-After. Directory selection remains the existing 20-row feeds with eight predecessor coordinates.
- Bound: sequential visits replace that snapshot; retired viewers drop destination hrefs and ignore late module loads. Verification status, suggestions and commands are independent endpoints and independent deadlines.
- Growth check: focused region, link and card suites pin call counts, retained identity and released callbacks. Native SQL growth stays with Accounts and Auth.

## Composed account capabilities

Settings owns `ports/accounts.ts`: exact-account Profile destination, managed action/detail reads,
rename navigation, current session observation and deliberate session recovery. `adapters/accounts.ts` owns the native
management/viewer-actions requests, cookie-viewer binding and server-function envelopes. `adapters/accounts-browser.tsx`
binds those operations and observes the installed session query through the Settings shell port. Ordinary Settings route composition supplies Accounts'
`profile-editor/address.ts` destination and public profile actions. The editable read supplies the address alongside
field advice. Keep it out of drafts and commands. Show the link and signed-out preview only for a canonical
handle on the current actor's own admitted read. Withdraw them during saving, recovery and readback.
A missing handle leaves local preview available. After a confirmed profile save, group the published actions
with Saved. The visitor dialog uses an independent anonymous read and returns to its trigger. Settings and
Inbox have no dependency on Accounts page or request implementations;
web-performance no longer declares web-accounts as a dependency.

`managed-account-vocabulary.ts` owns action names and availability; `managed-account-contract.ts` owns detail wire
validation; `managed-account-projection.ts` projects native management advice through a supplied destination resolver;
`managed-account-failure.ts` classifies failure values. Neither action nor detail reader imports the other. This removes
both recorded value-cycle edges and splits their two-file SCC into individual files. Native management GET remains the
only source of Auth action admission/navigation. Profile entry still requires its independent exact-resource operation
observation; identity, role, selection and a deployed destination never manufacture authority.

The session source supplies stable snapshots and removal events, without credentials. Viewer, immutable target, token
or client replacement permanently retires the original observation before retained callbacks or late responses can
restore action advice. Retry preserves the original request and the longest observed endpoint deadline. Expiry enables
deliberate recovery only. Rename and Safety consume the composed lazy read and refresh capabilities; their current-viewer
checks fence module loading, dispatch and completion. Security/deletion remain fixed trusted-issuer handoffs.

The shared Profile owner contract is `ports/profile-editor.ts`; presentation is `ports/profile-editor-view.ts`. Accounts'
delegated journey consumes that narrow command/read contract and receives the actual cards and navigation from its route.
Confirmation, immutable command custody, original retry, private advice preflight and current readback retain their
existing owner semantics. Profile address construction is a separate leaf and does not load an editor.

Both profile routes group display name, biography and avatar together and present public links as separate editable
rows. The save area carries local draft feedback while field and validation-summary links retain their focus targets.

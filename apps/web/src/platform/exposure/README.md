# Platform exposure management

Start at **Staff tools → Public availability** (`/{locale}/platform/exposure`, private and no-store).
Use the signed-in management read to distinguish groups closed to the public, groups requiring direct
account grants and groups open to the public. The sections keep the supplied order within this page.
Only a supplied continuation leads to more groups.

## Setting up a Realm

| Goal | Where to act | Exact target |
| --- | --- | --- |
| Let readers browse discussion filters for public Realms | Public availability → Public Realm discussion directory → Open | `realm_discussion_directory` |
| Allow someone to use discussion classifications | Platform administration → Direct product access → Realm discussion classification | `gate:realm_discussion_classification` |
| Allow someone to use a Realm’s book labels | Platform administration → Direct product access → Realm book labels | `gate:realm_book_labels` |

Opening the directory preserves existing visibility and action checks. The two private groups cannot
open to the public. Closing a public group keeps its grants. To remove a grant, revoke it separately.

Use [Platform administration](../../../../auth/home.md#platform-administration) for the two private
Realm groups. Verify with your platform governor passkey, look up the recipient, check the account ID
and choose **Direct product access**. Review the product and account before confirming a grant or
revocation. When either group appears under **Direct account grants only**, the link opens the fixed
`/admin` path on the trusted Auth issuer without a referrer, account, selection or return target. If
the issuer is unavailable, follow **Account Home → Platform administration**.

**Review grants in Resource access** opens the [Global grant editor](../../accounts/resource-access/README.md).
It checks `access:grant`, the acting account and principal, client consent and each delegable permission
independently. Ordinary Website sessions do not request the two Realm gate scopes. Only when the editor
offers the exact permission, select **Add grant**, **Account** and **Direct permission**. Verify the
recipient, choose the permission and review before confirming. Neither route confers Realm roles.

## Enrolling an Interactive Post reader

Use [Platform administration](../../../../auth/home.md#platform-administration) from **Direct account grants only**.
Start with reading. Grant execution, authoring and review independently. Each
[Interactive Post grant](../../../../../services/kernel/src/access/gates/README.md#interactive-posts)
has a separate status. None has a public opening control.

## Investigating access

The observation time is the shared read instant in UTC. **Show IDs and exact time** reveals the original
precision and each group's identifier for inspection and copy. A read cannot tell when a setting changed.

Use [group labels](groups.ts) for the same known feature in this list, recorded activity and gate permission
descriptions. For unfamiliar groups, space the words of a readable code on the list and keep the original ID
available. Show IDs immediately when names coincide. Exact IDs remain the targets for navigation and commands.
When the staff workspace has a current activity duty, the group name opens the existing activity log filtered
by that exact ID. The log checks its own read. A direct visit requires no extra discovery.

## Reviewing a change

Staff tools is the return destination, including after a refusal. Keep the observation, reload and recovery
with the list. On narrow screens put permitted actions below the group name. Read-only viewers get the
current state and no change buttons. Optional discovery failure has no bearing on a successful management
read. On failure, label any fallback list as partial with unknown status.

Selecting Open or Close moves focus to the review under that group. Show the exact group, effect and separate
confirmation. Cancel or Escape before submission sends nothing and restores focus to the opener when present.
While a read or command is pending, keep the current rows visible and prevent another send. After a page change,
focus the page heading. If the selected group is on another page, keep the review above the list.
Return to the reviewed group reads the captured page again and focuses the review. Require
the original group, eligibility and action to be available again before sending. A failed or refused
management read hides the private selection, actions and grant links. Distinguish an unknown result
from a recorded action even when its details cannot be shown. Only explicit retry can repeat an uncertain command.

## Management and discovery

The [Kernel gates](../../../../../services/kernel/src/access/gates/README.md) supply three distinct reads.

- `GET /v1/openapi.json` supplies the viewer-filtered installed route catalogue, including `x-exposure` and
  `x-action`. Its visible gate groups are a partial inventory, never a complete management inventory.
- `GET /v1/platform/exposure` returns `{ admitted: string[] }`, meaning **viewer admission** at T. It cannot
  establish public open/closed state, even for a governance viewer. This page does not use it as state.
- The native `GET /v1/platform/exposure/management` read supplies safe acting account/client IDs, independent
  current open/close advice, and one bounded page of `{ exposureGroups: [{ group, open, grantOnly, at }], next }`.
  Require both booleans. A missing or malformed field or a row claiming both open and grant-only makes the
  page unavailable. Only `grantOnly: false` and the matching action advice allow review, confirmation or
  retry. Never derive eligibility from a label, group code, discovery or a prior page.
  Retain the native time string verbatim. A page defaults to 20 groups (maximum 100). Continuation
  requires an explicit selection of the opaque signed `next`. Reload reads only the selected page. No count or complete-inventory claim is inferred. The default `data.ts:readCurrentExposure`
  binding calls that exact route independently of OpenAPI discovery. It validates the closed response, safe viewer
  context, action advice, ordered unique groups and common timestamp. `invalid_cursor`, denied and unavailable reads
  remain distinct. Start again drops only the opaque cursor and keeps the visit and page limit. The native contract is owned by
  [platform gates](../../../../../services/kernel/src/access/gates/README.md#current-management-configuration).
- The separate generated OpenAPI response remains viewer-filtered operation discovery and may supply only partial
  visible-group context. It is optional for this page and cannot establish management, open or close authority.
  Native action advice comes only from the management response's independent checks against each installed command
  on fixed Global Context. Neither `gate:any`, discovered groups, configuration read permission, scopes alone nor
  governance role names grant mutation. When management is refused or unavailable, visible discovery groups remain
  explicitly partial with unknown state and no controls.

The fixed native target is route 0, ID `00000000-0000-8000-8000-000000000000` (`governance-reach.ts` and
`gates/catalogue.ts`). Native commands already check the entire current formula before reading an old receipt,
then execute in the normal admission lane with ordinary write rate limiting.

Commands use the existing generated custom-method transport and an immutable group/action/body/idempotency key.
A recorded `{ group, open, changed }` is historical, including `changed: false`. The command performs a fresh
management read for that page, including on native uncertainty. Show its independently observed status and
UTC time beside the group receipt or above an explicit retry. The two results can disagree. An absent group
or unavailable management read supplies no public status.

If the browser loses the entire command response, request one read of the submitted management page with a
ten-second deadline. Check the original subject and CSRF in the Worker without refreshing credentials.
Verify the same browser visit, managing account and client before displaying the observation. This read
skips discovery and never resolves a lost command. Only explicit retry can resend the same immutable operation.
After a recorded response, the operator can explicitly review the next open or close in the same visit. Selecting it
replaces the settled review and captures its own continuation. Reload and paging alone keep the recorded review.
Paging and reload retain an unresolved immutable operation. A selected management page may supply a group
independently of the visible discovery catalogue, but sending still refreshes both that native source selection
and exact action authority. No automatic write, arbitrary group input, receipt-derived current status or local
persistence is allowed.

The [Realm availability story](../../stories/staff/workspace/staff-tools.stories.tsx) follows the operator
from Staff tools to the public directory. Its Global grant fixture assumes separate delegation and client
consent for both exact Realm gates. The partial-access story shows a denied grant review after a successful
management read. These illustrative replies do not establish live grant authority.

The optional catalogue parser bounds processing to 4,096 paths/operations and 256 visible groups, rejecting malformed
or oversized responses as unavailable. It preserves installed declaration syntax (`^[a-z][a-z_]{0,62}$`, reserved
`any`, `open`, `close`). It does not widen declarations to the command's historical hyphen allowance. It lists only
groups present in the viewer-filtered document and never projects action permissions.
The session guard also classifies this route as private so the root cannot prepare anonymous exposure during SSR.

The production route uses `readPlatformExposureBound` to return a serializable `{ page, sessionSubject, adminHref? }`
envelope. The server derives the optional link from the configured issuer alone.
The same prepared request supplies both `sessionSubject` and the credential. An absent subject remains
unbound. The mounted page compares the envelope's actual reader with the existing
successful session-cache observation before showing private rows or admitting a command. That comparison does not
authenticate the route or create browser authority from loader data. SSR can render only a reader-bound page
from the signed-in route's session cache. Mutation controls stay disabled until the mounted browser owner connects.

The feature-local lifetime observes only committed session success, error and removal events. Ordinary fetch and
observer notifications and route IO closure allocation do not retire it. A same-subject successful replacement keeps
healthy read-only rows but retires its pending read and frozen CSRF continuation. A different subject, sign-out,
retained-data error, removal, provider replacement or real unmount retires the rows and continuation. An eligible
fresh visit must perform a new bound read before it can act. Confirm and explicit retry retain the first CSRF token
and the exact frozen operation. Retired or late command results remain hidden historical state, and cannot settle a
successor. Standalone `PlatformExposurePage` keeps its injected Page/IO path without claiming session authority.

The retained integration command `bun scripts/worker-check.ts --local -- bun run --cwd apps/auth test` includes
“Manage existing platform exposure data through native open and close actions preserves exact current native
authority target privacy and immutable operation readback”. The focused local transport tests exercise the web
contract with explicitly labeled fixtures. They do not replace native permission-formula, replay/revocation,
transactional opening, Origin/CSRF, discovery/gate-filtering or end-to-end privacy acceptance.

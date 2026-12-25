# Platform exposure management

Route: `/{locale}/platform/exposure`, private and no-store. This slice consumes native discovery and commands;
it reuses the ordinary resource-access screen for tester grants and installs no parallel writer or flag engine.

Decision: When native management is refused or unavailable, retain only the generated viewer-filtered group names as
partial context with unknown status and no controls; they never imply a complete inventory or current authority.

The admitted management view links to the existing localized Global resource-access route. That page independently
checks current `access:grant`, client/principal authority and delegable gate actions before review or write. Opening
and closing retain tester grants; the operator explicitly revokes a grant through Resource access. A link is
navigation, not grant advice. Unavailable or denied management retains no tester-grant link or private inventory.

## Investigating access

Start at Staff tools → Public availability. Read the closed groups first. Each section keeps the response
order within this page. Only a supplied continuation leads to more groups. The observation time is the
shared read instant in UTC. **Show IDs and exact time** reveals the original precision and each group's
identifier for inspection and copy. A read cannot tell when a setting changed.

A closed group requires a grant. Some require a direct account grant. The response supplies no per-group
eligibility to open, grant inventory, dependency graph or diagnosis of a person's access. For an open group,
check the other permissions and groups required for the affected operation. Resource access independently
authorizes the review of tester grants.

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
focus the page heading. If the selected group is on another page, keep the review above the list and require
the original group and action to be available again before sending. A failed or refused management read hides
the private selection, actions and grant link. An unknown result stays distinguishable from a recorded action
even when its details cannot be shown. Only explicit retry can repeat an uncertain command.

## Closed native declaration and Accounts owner handoff

Current native source is `services/kernel/src/access/gates/`:

- `GET /v1/openapi.json` supplies the viewer-filtered installed route catalogue, including `x-exposure` and
  `x-action`. Its visible gate groups are a partial inventory, never a complete management inventory.
- `GET /v1/platform/exposure` returns `{ admitted: string[] }`, meaning **viewer admission** at T. It cannot
  establish public open/closed state, even for a governance viewer. This page does not use it as state.
- The native `GET /v1/platform/exposure/management` read supplies safe acting account/client IDs, independent
  current open/close advice, and one bounded page of `{ exposureGroups: [{ group, open, at }], next }`. The consumer
  uses the owner's `CurrentExposure` projection and retains the native time string verbatim. A page defaults to 20
  groups (maximum 100), and continuation is an explicit user selection of the opaque signed `next`; reload reads
  only the selected page. No count or complete-inventory claim is inferred. The default `data.ts:readCurrentExposure`
  binding calls that exact route independently of OpenAPI discovery. It validates the closed response, safe viewer
  context, action advice, ordered unique groups and common timestamp. `invalid_cursor`, denied and unavailable reads
  remain distinct; Start again drops only the opaque cursor and keeps the visit and page limit. The native contract is owned by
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
A recorded `{ group, open, changed }` is historical, including `changed: false`. Current status needs a fresh native
read; loss of a response remains unknown. Only an explicit user retry can resend the same immutable operation.
After a recorded response, the operator can explicitly review the next open or close in the same visit; selecting it
replaces the settled review and captures its own continuation. Reload and paging alone keep the recorded review.
Paging and reload retain an unresolved immutable operation. A selected management page may supply a group
independently of the visible discovery catalogue, but sending still refreshes both that native source selection
and exact action authority. No automatic write, arbitrary group input, receipt-derived current status or local
persistence is allowed.

Native acceptance, recorded native stories, browser review and full Goal closure remain integration debt. This
handoff explicitly keeps the original acceptance command and full acceptance conditions; local typing is not that proof.

The optional catalogue parser bounds processing to 4,096 paths/operations and 256 visible groups, rejecting malformed
or oversized responses as unavailable. It preserves installed declaration syntax (`^[a-z][a-z_]{0,62}$`, reserved
`any`, `open`, `close`); it does not widen declarations to the command's historical hyphen allowance. It lists only
groups present in the viewer-filtered document and never projects action permissions.
The session guard also classifies this route as private so the root cannot prepare anonymous exposure during SSR.

The production route uses `readPlatformExposureBound` to return a serializable `{ page, sessionSubject }` envelope.
`sessionSubject` is captured from the same prepared request that supplied the credential for that read; an absent
subject remains unbound. The original `Page`, `readPlatformExposure` and `changePlatformExposure` contracts stay
unchanged for standalone callers. The mounted page compares the envelope's actual reader with the existing
successful session-cache observation before showing private rows or admitting a command. That comparison does not
authenticate the route or create browser authority from loader data. The page keeps the existing private first-render
boundary: SSR can render only a reader-bound page from the signed-in route's session cache, and mutation controls stay
disabled until the mounted browser owner connects.

The feature-local lifetime observes only committed session success, error and removal events. Ordinary fetch and
observer notifications and route IO closure allocation do not retire it. A same-subject successful replacement keeps
healthy read-only rows but retires its pending read and frozen CSRF continuation; a different subject, sign-out,
retained-data error, removal, provider replacement or real unmount retires the rows and continuation. An eligible
fresh visit must perform a new bound read before it can act. Confirm and explicit retry retain the first CSRF token
and the exact frozen operation. Retired or late command results remain hidden historical state, and cannot settle a
successor. Standalone `PlatformExposurePage` keeps its injected Page/IO path without claiming session authority.

Retained integration acceptance: `bun scripts/worker-check.ts --local -- bun run --cwd apps/auth test`, including
“Manage existing platform exposure data through native open and close actions preserves exact current native
authority target privacy and immutable operation readback”. The focused local transport tests exercise the web
contract with explicitly labeled fixtures; they do not replace native permission-formula, replay/revocation,
transactional opening, Origin/CSRF, discovery/gate-filtering or end-to-end privacy acceptance.

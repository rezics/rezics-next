# Resource access

## Review and return

A resource link needs a fresh, matching read for the signed-in caller and session revision. The route reads
again. Accept a return to the same language and resource for the Community section of Realm management
or the originating Collection window. An admitted resource can also return to the fixed same-language
[Staff permissions](../../staff/permissions/README.md) address. That workspace embeds the same session-bound
editor for Global grants and supplies its duty templates. The destination checks its own admission and search.
Direct visits return to the known resource, platform exposure for the global resource, or Accounts when
scope is unavailable.
Use ordinary routed navigation so a draft or unresolved command can still interrupt departure.

Lead with resource and acting authority. The authority disclosure lists the current client's grantable actions,
separate from a recipient's grant or an installed role's expansion. A grant is one source of access.
Show direct permissions by name, keeping unknown codes visible. The details menu retains exact identifiers.
Lists and change reviews use the same local dates and say when access has no end date or no time limit.
Filter just the returned window by recipient, status, role or permission. Use the shell's page search when
mounted and keep an inline fallback for other hosts. Keep the private filter through successful moves under
the same authority, including empty and one-row responses. Leave it out of site searches, history and URLs.
Keep one action trigger per grant even for identical recipients. The phone action sheet identifies the selected
recipient and permission. A grant editor stays in view after sheet dismissal and Cancel restores its own trigger. The Global Context
needs no identifier beside its name. Keep the full reference in details, including at confirmation. Show management controls only for
a manageable row with a ready guard. A foreground read locks changes while retaining the last admitted rows.
Loss of admission removes them. Changing the source or losing permission retires its editor and confirmation.
Grant review leads with the recipient, resource and acting authority. Show supplied handles beside names. Offer exact references in one disclosure within the review. Compare only an edited grant with
its proposal. A new grant shows the addition alone because the recipient may already have other grants.
When editing a direct grant with multiple permissions, preserve the full selection for date changes.
Selecting one replacement permission replaces the set. Review shows both sides.
Revocation shows the exact recipient, resource, acting authority, grant and validity before confirmation.
The page cannot determine the last owner from a window of grants.

The [2026-11-21 comparison](../../../../../docs/research/community-platform-comparison-codex.md#who-manages-what)
records SMF's independent moderation checks and XenForo's separate staff powers. Apply the same distinction to
roster access, membership commands and grant review. The [2026-12-12 phone review](../../../../../ref/web/reference-structure.md#observed-pages-before-the-rebuild)
found stacked navigation pushing work off screen. Keep the return beside the scope and the filter beside
the results. The [Community journey](../../stories/account/account-access/resource-access.stories.tsx)
exercises a read-only group, delayed refresh, owner revocation cancellation and draft-protected return.

## Recognizable and exact identity

Resource identity, acting-as presentation and owner-transfer labels lead with recognizable labels supplied by the
current DTO. Show a known resource kind, or an honest generic resource when no title is supplied, and retain visible
organization/Realm role meaning. Missing labels stay unavailable. Give a generic resource, unnamed or deleted recipient, or ambiguous handleless account a distinct short reference. A click copies the complete value.
Keep route, type and all IDs in technical details. The acting account and any delegating principal describe
the current authority. The grant records supply no historical grantor. Exact transfer operands remain
inspectable before confirmation.

This presentation covers `identityName`, `subjectTitle`, `SubjectName`, the ready resource/acting-as area and
`owner-transfer.tsx`. Shared presentation lives in `identity.tsx`. It consumes only the existing 20-grant/22-identity
DTO, adds no identity lookup or I/O and preserves the explicit transfer lookup. Adapters, native/API authorization,
session/credentials, mutations and uncertain retry retain their existing contracts.

The [quality findings](../../../../../docs/research/quality-round3-backlog.md#resource-access-separate-recognizable-roles-from-exact-machine-identity)
are supporting source/visual evidence with the report's capture limits; they do not establish this journey's native,
browser or visual acceptance.

Revocation and owner transfer use the [account confirmation dialog](../confirmation-dialog.tsx).
Each view supplies the current grant and actor facts, and keeps the callback that validates and submits its exact
command. Escape or Cancel closes the review. The Resource Access Lost Response and Owner Transfer stories
exercise the mounted confirmation and its initial Cancel focus with synthetic responses.

## Current requests and recovery

Decision: use the existing account ten-second deadline for each native request, with fifteen-second review,
twenty-five-second lookup/grant and thirty-five-second transfer BFF envelopes; only an explicit retry replays
the original pending command. Each envelope includes the native phases plus five seconds for delivery.

The mounted route keeps unresolved controllers under its QueryClient, resource and monotonic session revision.
Return reattaches the original IO and reloads current disclosure without sending a command. Route IO captures
the original CSRF header and checks the existing session observer before dispatch; caller replacement hides the
old loader observations and starts a current read. Settled controllers are released. This implements the
[Accounts decision](../../../../../docs/accounts/access.md#recover-an-uncertain-grant) with the existing
controller, session observer, CSRF check and native replay, without a new transport or persisted command format.

Decision: permission search filters only the current native response, keeps the selected choice visible, and shows
returned nondelegable roles disabled with their returned action expansion.

Number the admitted path from one. Offer First, the eight most recent predecessor positions, the current
position and only the forward step supplied by the current response. Jump directly to a retained coordinate,
discarding later positions after the fresh read succeeds. Show no inferred total. Retain at most eight admitted
predecessor cursors, the current cursor and one staged target. Retry repeats that exact read. First can
deliberately replace a failed cursor, even if the second page never loaded. A fresh visit or command readback
starts at First with no predecessors. The coordinates hold at most 10 cursor strings, or 40,960 JavaScript code
units at the native 4,096-unit cursor ceiling. Each explicit Next, Previous, First, page Retry, or current-page
reload performs one bounded native `grants.read` with the existing ten-second native deadline and fifteen-second
review envelope. Only the current admitted twenty-row page and its supplied identities remain in memory; history
never restores old rows or management authority.

The deadline includes headers and body decoding, races transports that ignore cancellation, composes caller
cancellation and releases its timer/listeners. Resource/account/session retirement still invalidates late
continuations. A stalled review becomes unavailable; a potentially dispatched command stays uncertain with
its exact key, resource, recipient, reference interval and payload. A fresh review only changes the current
observations. It never resolves or reauthorizes the pending write. Native receipt headers retain their session
token for the current review even if receipt decoding times out. A confirmed write with unavailable readback
remains confirmed, with no current ownership claim. Last-owner and permission decisions remain native.

Recipient lookup retains each form's draft and existing currentness/outcome rules. Grant review consumes the
native identities already in its DTO and requires no optional Web recipient hydration or additional lookup.
All recovery states reuse the existing unavailable, lookup and exact-operation retry copy in all eight locales.

Sources: this page group's data, recovery, forms and route; Web account management's read deadline and lifecycle
request conventions; the native Realm ownership section of Access's README and the current Accounts decisions.
No external reference source is required for this request-lifetime change.

Decision: current-page admission refresh preserves one in-memory grant or transfer draft for the exact resource,
caller and source grant. Preserve text and selections through loading, preparation and unavailable reads; require
fresh recipient lookup and review after remount. A definitive denial, changed caller/resource, replaced source grant,
confirmed submission or deliberate editor/window replacement retires the draft. Hidden drafts still protect departure.
The command owner retains pending writes separately. Show the original short references by Retry, with the
exact command and request key in technical details. A current read never relabels or rewrites them. A successful native grant response must acknowledge the submitted
resource, subject, interval and role/actions; an empty or unrelated 2xx body remains uncertain.

When a supplied identity identifies the resource itself, its recognizable label leads the resource and transfer
review. Exact references remain inspectable without new identity requests. Transfer confirmation includes the acting
account and any delegating principal along with both owners and the source interval.

Decision: an unavailable or denied page recovers through its Retry grant page control; the current-page reload appears
only over a shown page. A restored draft has no verified recipient, so Review refuses with the invalid-form copy until
a fresh lookup succeeds; Review is disabled only while a lookup is in flight.

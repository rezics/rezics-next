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

Lead with resource and acting authority. Show the current client's grantable actions and each installed role's
permissions in separate anchored panels or phone sheets. Keep the recipient visible in the role sheet.
A grant is one source of access. Give Add grant and each staff template its own row so the in-page editor
can keep the grant list, other commands and departure controls available during review.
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

Check roster access, membership commands and grant review independently. Keep the return
beside the scope and the filter beside the results so navigation leaves room for the task on a phone.
The [Community journey](../../stories/account/account-access/resource-access.stories.tsx) exercises
a read-only group, delayed refresh, owner revocation cancellation and draft-protected return.

## Delegate discussion filing

On an owned Realm, open **Manage Realm → Community → Resource access**. With grant authority
for `thread:classify`, add a grant, find the account and select **Classify discussions** as the direct
permission. New Realm grants start without a selected permission or role. Review the recipient,
Realm, permission and dates before confirming. To withdraw the assignment, revoke that grant.
Leave other grants for the same recipient intact.

A delegate with current read and participation rights can change ordinary assignments on another
person's [discussion](../../community/realm-catalogue-navigation.md). This permission alone gives
no membership, extra readership, manager-only choices, Subject approvals or field configuration.
Revocation leaves the recipient's independent ability to file their own discussions intact.
The [grant and revoke story](../../stories/account/account-access/resource-access.stories.tsx)
returns to Community after confirming that an unrelated grant survives.

## Recognizable and exact identity

Each admitted Collection window shares one optional [Library choice read](../../library/collections/collection-choice.ts)
for its acting account, exact resource and locale. The [mounted view](collection-title.tsx) bounds it to ten
seconds independently of grant admission. Discard the label on replacement or loss of that window or session.
Account identities and return addresses cannot name a Collection. A missing or mismatched title leaves the
short reference, the exact return and the existing reload action. The choice never authorizes a command.

Keep the title, short reference and any disclosed curator together through the scope, phone sheet, editor
and review. This distinguishes same-name Collections even when both have the same recipient and permission.
Keep the full title in the heading and in review details when shortened. Show the selected grant's state
and permission through revocation. Cancel returns to its own trigger.

The [identity view](identity.tsx) uses the grant page's supplied identities for the actor, any delegating
principal and recipients. Keep organization and Realm roles visible. Give a generic resource, deleted or
unnamed recipient, or ambiguous handleless account a distinct short reference. A click copies the complete
value. Keep route, type and all IDs in technical details. Grant records supply no historical grantor.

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
[Accounts decision](../../../../../docs/capabilities/accounts/access.md#recover-an-uncertain-grant) with the existing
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

Transfer confirmation includes the acting account and any delegating principal along with both owners
and the source interval. Exact references remain inspectable before confirmation.

Decision: an unavailable or denied page recovers through its Retry grant page control; the current-page reload appears
only over a shown page. A restored draft has no verified recipient, so Review refuses with the invalid-form copy until
a fresh lookup succeeds; Review is disabled only while a lookup is in flight.

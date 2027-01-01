# Staff workspace

Open Staff tools from the signed-in account menu. The localized `/platform/staff` route owns the overview,
personal moderation tasks, account search, Global grants, Realm ownership claim selection and activity history.
It shares the site's account controls, inbox, appearance, collapsible rail and phone drawer. A queue can supply
its own deeper task navigation. Use the overview to switch duties. The application logo returns home.

## Choose a destination

- **Review** shows authorized moderation queues, catalogue reports, verification and Realm ownership claims.
  Use My tasks to inspect assignments, transfer offers or an exact report by site link or ID. Metrics describe the displayed
  scope and window. A continuation never implies access to a specific Board. Choose another scope or continue
  in the [workbench](../moderation/workbench-queue/README.md). Verification shows up to ten pending requests
  with a plus sign for a further page. Review account evidence in [verification](../account-verification/README.md).
- **Catalogue operations** links to [import review](../features/import-review/README.md) and catalogue preview
  and publication. A selected Context retains its own review route.
- **Platform management** offers [user lookup](accounts/README.md), [staff permissions](permissions/README.md),
  [public availability](../platform/exposure/README.md) and [activity](audit/page.tsx). Account search requires
  at least one Global account duty, reviewer admission or Global grant management. After selecting an account,
  use its current exact permissions for lifecycle, verification and erasure. A duty template fills a grant draft.
  The editor checks the recipient, actions, resource and duration again at review and submission.

My tasks puts the transfer offer before the current assignee. The report reference opens separately
from the case so copying it never navigates. Inside the case, inspect the assignment and note authors
before taking over. Find a moderator by handle or exact account ID and check the returned account before offering a handoff. Return from a case to the staff list or exact lookup that opened it, including
after an automatic return on resolution. A direct visit keeps the scoped queue destination. Back rereads the selected window for the same session and history entry. Keep
continuations in memory and return focus only if the original case is still available.

The expanded My tasks list follows up to three additional credential-bound cursors when entire native windows
lose all their assignments. Keep one displayed page with at most twenty tasks, use one ten-second deadline and
stop on any rows, cancellation, failure, a repeated cursor or a missing continuation. A longer run of empty
windows keeps explicit paging. The three-task preview, exact report lookup and first-page metrics each retain
their original single-window scope.

Press Control+K or Command+K to focus the shared search. The focus panel offers the exact account
and report lookups admitted for this workspace. User accounts starts with the account scope and My tasks
starts with report lookup. Remove that scope for a fresh public search. Switching lookups clears unsubmitted
text. A route opened with an exact ID keeps that selection in the result and leaves the search field ready for a new lookup. A change of reader or lookup
availability retires the drafts. Return to Staff tools to see current duties.
Activity history accepts actor handles or exact account IDs and target handles prefixed with @.
Leave bare group names and digests unchanged. Changing only the date or action keeps a resolved account
bound to its immutable address. Applying or clearing a filter resets pagination.

A claim reviewer can select a joined Realm or paste a Realm link or ID. Local membership gives no platform approval rights.

## Composition and lifetime

`address.ts` accepts only the view's own public handle or identifier. `directory/` prepares one private,
no-store reader and probes native owners in parallel. The browser receives a session binding, expiring
destination advice and the bounded verification summary. Never send evidence, grant inventory, command advice
or continuations through the directory. Personal tasks and activity have separate authorized reads, failure
recovery and expiry. Every destination reads and authorizes its own data and commands.

The directory requests at most 20 moderation scopes, with a separate one-row Global report read only when
necessary. A single Global viewer-actions response checks each exact action and operation pair. Global grants,
one activity entry, one availability group and pending verifications are independent reads. An admitted empty
queue is still reachable. Hide denied entries and empty groups. A complete, empty observation has its own state.
An incomplete check offers retry, retaining still-valid links for the same reader.

Use the [Staff address](address.ts) for a return destination and
[workspace duty](workspace.tsx) for current navigation advice. The
[review deadline](../settings/managed-read-deadline.ts) bounds each Staff read through body decoding.
A changed reader retires all prior links, search input and private results. Moderation uses the native
exclusive horizon. Other links expire within 30 seconds. Refresh shortly before expiry while the workspace
is visible and check the clock on return and activation. Never replay a command during a refresh. A mounted
grant editor owns its private draft and request lifetime independently of link expiry. Direct visits to
individual tools perform no additional Global directory reads.

[Staff stories](../stories/staff/README.md) use the production shell and synthetic native responses.
[Interface guidance](../../../../docs/design/README.md) ·
[Reference review](../../../../ref/web/reference-structure.md#outside-references)

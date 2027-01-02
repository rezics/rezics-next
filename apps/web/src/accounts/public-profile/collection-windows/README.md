# Public Collections windows

The named route uses the [public profile page links](../README.md#moving-through-public-lists).
It retains the current cursor and up to eight admitted predecessors. Choosing a later page or
returning to a retained cursor makes one fresh BASIC read. Page one uses the composition. A jump
to an earlier page discards later positions only after admission. Each cursor has a 4096-character
limit and each page contains at most 24 rows. Keep no earlier response bodies.
A displayed public list can skip up to three empty pages by replacing the current URL with the supplied
cursor. Retry the actual attempted address if a replacement fails. Previous returns to the last visible address.
A pending public page shares one bounded check with any other waiting lists in the same document.

The [page binding](../README.md#page-application) supplies the admitted profile and list to the
Collections reader. The host does no additional composition planning or profile lookup.

The served path is the named-view loader → agentViewQuery → readAgentPage → loadPublicAccountJourney →
continueAgentList → anonymous accounts({accountId}).collections.get with exact cursor, planned limit and BASIC.
The composition descriptor continues to supply only the initial window. Native order and repeated associations remain.
The list requires both `publicViews.collections` and `account.collections`. Detail links keep their
existing destinations and `collection.get` exposure. Private reader preference retirement remains independent.

Only admitted responses commit movement. A failed list or profile read preserves the exact target and admitted
coordinates. Retry reloads the current address unchanged, including how its cursor is escaped, and commits a
coordinate at most once. A failed later list can also return directly to the first page. Invalid cursors
offer a deliberate restart. An empty final page keeps links to reachable earlier pages.
Returning to page one removes only cursor fields, preserving unrelated query bytes and the fragment.

The shell withdraws the reading during navigation. Only the exact pending route address can carry the
history across that unmount to an equivalent published profile. Account, view, locale, changed public
profile, denial, exposure loss and disposal retire the visit, even on return to the original account.
Keep focus on the initiating control until admission. New input, focus movement, failure or retirement
cancels the focus transfer.

On persisted pagehide, both the Profile overview and named Collections route synchronously withdraw their
display before the browser freezes it and cancel the exact transport. Persisted pageshow cancels any
intervening read for that query and reruns the route loader. Keep the page withdrawn until the mounted
observer sees the new publication or a later one, including when its contents are identical. A withdrawn
named view follows the existing overview redirect. A failed refresh offers Retry without restoring old rows.
Independently public Collection links keep their own admission.

When focus left on a Collection, keep only the account and the focused, following and preceding
Collection paths in this document. After admission, match those paths in order against the current
list. Fall back to its heading or the profile heading. Another account, view, explicit focus change,
pointer input or key press cancels the transfer. See [Back after withdrawal](../../../../../../docs/development/tasks/profile-return.md).

Remaining gaps: integrated native/publication, browser and root acceptance belong to the controller. Other account
lists and Realms have independent backward-navigation owners. Collection commands and detail return remain out of scope.

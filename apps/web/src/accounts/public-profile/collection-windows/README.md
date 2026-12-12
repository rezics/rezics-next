# Public Collections windows

Decision: retain eight admitted preceding cursor coordinates plus current in the named route's local visit;
Previous and First reread one replacing native BASIC window rather than retaining predecessor rows.
Each cursor is bounded by the route's 4096-character admission; the existing plan limit is at most 24 rows.
No storage, extra query fields, private read, per-row hydration or detail-return protocol is introduced.

The named route installs the [page binding](../README.md); its host accepts a page-owned reading projection and
never plans a composition or reads an Agent profile.

The served path is the named-view loader → agentViewQuery → readAgentPage → loadPublicAccountJourney →
continueAgentList → anonymous accounts({accountId}).collections.get with exact cursor, planned limit and BASIC.
The composition descriptor continues to supply only the initial window. Native order and repeated associations remain.
The publicViews.collections publication gate and account.collections exposure remain required; detail links use their
existing destinations and collection.get exposure. Private reader preference retirement remains independent.

Only admitted responses commit movement. A failed list or profile read preserves the exact target and admitted
coordinates. Retry reloads the current address unchanged, including how its cursor is escaped, and commits a
coordinate at most once. A failed later list can also return directly to the first page. Invalid cursors
retain deliberate restart. Empty final windows retain backward controls. Direct entry invents no predecessor.
First removes cursor fields only, preserving unrelated query bytes and hash. The shell withdraws the reading during
navigation. Only the exact pending route address can carry coordinates across that unmount to the equivalent
published profile. Account, view, locale, changed public profile projection, denial, exposure loss and disposal
retire the visit, including A/B/A.
Focus belongs to the activator until admission; user focus/input, failure and retirement cancel its handoff.

On persisted pagehide, both the Profile overview and named Collections route synchronously withdraw their
display before the browser freezes it. Persisted pageshow cancels any earlier read for that exact query and
reruns the route loader. Keep the page withdrawn until a new publication arrives, including when its contents
are identical. A withdrawn named view follows the existing overview redirect. A failed refresh offers Retry
without restoring old rows. Independently public Collection links keep their own admission.

Remaining gaps: integrated native/publication, browser and root acceptance belong to the controller. Other account
lists and Realms have independent backward-navigation owners. Collection commands and detail return remain out of scope.

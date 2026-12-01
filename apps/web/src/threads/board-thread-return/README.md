# Board reading return

Decision: carry the admitted original Board URL as `boardReturn` through the existing thread route, reply navigation and sign-in; treat it only as navigation, with native readers and commands retaining authority.

Web prepares `BoardPreparedNavigation.href` from `boardSearch` and passes it through the existing
`BoardCommunity` and `BoardFeed` props. It binds the opaque cursor, sort, locale, optional question status,
and admitted Subject community return (including selected place and Realm). Each row adds its section and
occurrence as a focus locator. Search-result links carry the text query and question status together.
The route stores only navigation operands and the row locator.

`threadSearch` consumes `boardReturn` on both thread routes. Canonical redirects, linked replies, reader
continuation, composer sign-in and refresh forward the admitted value. `BoardContext` uses that origin only
when the disclosed Board matches. Direct thread entry retains its ordinary Board link. There is no ambient
last-visit lookup or history-state fallback, so route and session replacement cannot borrow another visit.

The Board and Thread headers and the History current-context panel share `ConversationContextBreadcrumb`. The
shared renderer owns the ordered list, separators and link sizing. The Thread header still supplies the exact
native link for a matching Board return. History supplies its admitted current place, canonical Board and live
conversation. Global is a text item, and the selected revision keeps its separate immutable destination.

The sign-in local URL policy admits navigation. The Board schema then recognizes the mounted Board route
and reuses its search validator. A return reopens that exact native request. Invalid frontiers use the Board
reader's existing restart state. Restart preserves the original Board order, question status, text query,
and Subject context while dropping the frontier. Changing the question filter also starts at the first
page. The [native Content contract](../../../../../services/kernel/src/content/README.md#accepted-answers-on-the-configured-board)
owns status eligibility and filter scope.

The supplied opening row arrays retain duplicate occurrence metadata beside the compatibility identity
map. Pin curation, reader leases, cache observation and command authorization remain in their existing owners.

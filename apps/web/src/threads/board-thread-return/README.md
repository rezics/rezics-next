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
page. The [native Content contract](../../../../../services/kernel/src/content/reviews-contract.md#accepted-answers-on-the-configured-board)
owns status eligibility and filter scope.

The supplied opening row arrays retain duplicate occurrence metadata beside the compatibility identity
map. Pin curation, reader leases, cache observation and command authorization remain in their existing owners.

## Return after starting a thread

The signed-in New thread link carries the mounted Board's prepared `boardReturn` without a row anchor.
The composer admits an origin for its Board and locale. Its Board return and the published Thread's Back
to this board link reopen the same Board request. Existing authoring `returnTo` links retain their Subject
or Realm destination for direct composer entries. The visit keeps its admitted return during loader
refresh and retry. The return address carries navigation only, and native admission governs reads,
cursor validity and posting.

Use a published discussion Board with an authorized author, two distinguishable native result windows in
the New order, and an admitted parent link. Record the opaque cursor returned by the first window, the
first visible row in the second window and the parent href before leaving the Board.

- **Desktop** Enter the Board from a Subject's community under a selected Realm. Select New, choose Next,
  open New thread and type a title. Use the editor's Board return, choose Stay and verify the draft is
  intact, then use the same return and confirm Leave. Verify the Board requests New with the
  exact recorded cursor and shows the recorded second-window row. Follow its parent link and verify it
  opens the same Subject community with the same selected Realm and original position.
- **390px** Enter the Board from a selected Realm reading page. Select New, choose Next, open New thread
  and publish an ordinary discussion. Verify the new Thread opens at its canonical address. Use Back to
  this board and verify the same New cursor, second-window row and parent href. The Board return URL is
  anchorless. Follow the parent link to the same Realm reading page and position.
- **Invalid origins and frontiers** Supply an external URL or a Board URL for another Board or locale as
  the editor's `boardReturn`. The editor and an acknowledged publication continue with the destination
  Board's ordinary fallback. Expire a valid second-window cursor before returning. The Board shows its
  existing restart state, and Restart keeps New and the parent href while dropping the cursor.

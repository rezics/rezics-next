# Earlier results for questions, answers and Realms

[Earlier acceptance results](../continuous-improvement.md)

Read each observation against its named revision and environment. Check [current release scope](../../scope.md) before relying on an earlier result.

## CI-QA-01 · Operable question and answer previews · verified

The [Questions journey](../../../apps/web/tests/native/first-public-community.host.test.ts) follows a question from
a Realm through Subject Questions, two distinct replies, selection, an edit and the reader's return. Eight locales
have completion messages. The membership step now opens the Joined menu or sheet to find Leave. Dismissing
the menu keeps membership intact.

On `00b71fa133a4d` the managed case passed both desktop keyboard and independent 390 × 844 phone touch
in 207.931 seconds. Two readers joined for each walk. The responder sent two replies to the exact opening.
Each selection returned 204, announced confirmation in the existing status and linked the chosen revision.
Closing the phone action sheet kept the current edit active. Each edit and its readback returned 200.
The Inbox opened the edited Post while the accepted answer still opened the distinct original revision.

Both walks returned to the same question in the original Subject window. The question link stays mounted
when the reader's controls arrive. Its title and focus outline were visible on both devices. Desktop
Shift+Tab left the link and Tab returned to it. The two completed walks matched the returned journal and
the managed run settled successfully.

## CI-QA-02 · Recover an unavailable accepted answer · verified

Board and Thread owns recovery on the exact revision and Thread routes. The independently admitted Board return
landed in `5abd53785edc`. The Thread clear flow landed in `2412d20ee6a1`. Official Client and OpenAPI in
`73ca09772018` carry the current native clear capability. Host C `mx6wv8sq-e149bf15` passed 124 HTTP and
11 schema assertions for the withdrawn selection, current audience and safe withheld row. The independently
selectable [CI-QA-02 native Web case](../../../apps/web/tests/native/README.md#withdrawn-accepted-answer-recovery)
exercises the installed journey from withdrawal through author clear and replacement, including the admitted
Board return and a separate cold-link read.

B `mx784m58-564617ab` on `541e57685648` exercised the exact withdrawn revision, the original Answered Board
return, the withheld Thread row and a separate neutral cold-link read. It stopped during the combined author
reload and clear stage. The scoped witness now records the native author capability, the freshly mounted
signed-in Thread and Clear control, the exact native PUT status, and native readback separately from the live
confirmation. The mounted controls pass with admitted author data. The installed author clear and replacement
then passed on B `mx79bun6-1c7925cd` at `b64650e51ceb`. The hidden selection remained unavailable to the reader.
The author received the current clear capability, sent one browser command and observed one native PUT with
status 204. The stored selection advanced, cleared its answer and consumed the capability. A fresh reader saw
the exact replacement and retained the admitted Board return. The returned journal matched the settlement digest.
Source, remote and transport cleanup were verified.

## CI-QA-03 · Join a Realm and return to the answer from Inbox · verified

Board and Thread own the mounted journey with Realm Web and Inbox. Existing witnesses cover membership,
public posting and answer selection on separate entities. One fresh acceptance starts at the public Realm
directory and follows the same Realm, Board, Thread and reply through join, question, second-account
answer, acceptance and the existing reply notice. Edit the reply after acceptance to distinguish the
notice's exact Post from the selected revision. Exercise exact read and list return with keyboard and touch.
CI-QA-02 retains authority and recovery qualification for hidden selections.

The [scoped native Web case](../../../apps/web/tests/native/README.md#realm-question-and-answer-return)
extends the CI-QA-01 entry with this mounted journey. Managed B run `mx6zrd0g-a023a9b3` confirmed desktop
membership, question and reply publication, acceptance, the reply edit, and the exact Inbox return to
the original Unread window. The case then stopped in the Answered Board segment. `5262482c4fed` makes
the witness follow the Board's bounded visible continuation and retains fixed operation labels for the exact
row and historical revision. Seven Chromium fixture cases and seven focused Board checks passed.

On `b377e7fe2c28a`, B `mx72v3gc-49eebb0d` completed the desktop walk. It read the selected historical
revision, returned to the exact reply and Answered Board row and window, and left the Realm. The phone walk
stopped during Alice's first sign-in attempt. The Auth fixture now verifies the signed-in shell and the visible
account control at the active width. The receipt records the actor and fixed sign-in operation. The full phone
journey still needs a managed witness. B `mx73zdpx-18deca26` passed both desktop Auth sessions, Realm Join
and question creation. It stopped in the combined reply stage, before answer selection. The witness now
confirms the mounted editor and exact parent for each reply, then records the native POST status, independent
Post readback, and visibility of the exact reading row as separate operations. Both receipts remain available.

B `mx759pmw-83d10455` completed the desktop walk again on `a8603f8b53ad`. On the phone both distinct
replies returned native 201 and an independent current Post read returned 200 for each. The first reply became
visible. The second never met the exact mounted row assertion. A focused mounted regression reproduced the
first reply's refresh replacing the reader while the second write was in flight. A same-visit late receipt now
requests a current page read. The focused case displays both exact rows and checks session replacement. The
next native receipt distinguishes a missing or hidden row from composer acknowledgement.

B `mx77d3dv-6b18aa9e` on `c4478cb92083` completed the desktop walk. Both replies on the phone returned native
201, separately read back as 200, and appeared in the same reader. The asker accepted the first reply, observed
the edited Post through the exact Unread Inbox return and found the Answered row with the correct Board window
and anchor in its link. The touch activation then failed to show the expected Thread heading. The receipt combined the
tap, document navigation, and Thread heading, so it cannot identify which one failed.

The witness now records the trusted input, exact Thread document request and status, and first scoped
Thread landmark separately. It waits for the exact URL with the original Board return, then for the
conversation's level-one heading. In focused 390-pixel Chromium controls, the earlier assertion passed
a canceled tap by matching the Board row heading, and timed out after a committed document whose
Thread heading arrived after five seconds. The corrected witness rejected the canceled navigation and
admitted the delayed exact heading. Published Storybook touch controls also reached the Thread in
anonymous and recorded signed-in sessions.

B `mx78rcn2-449a5782` on `e4822d369e14` passed both desktop reply writes and readbacks, acceptance, the edit
and exact Inbox return. It stopped at the first Answered window, before attempting Next or entering
the Thread. The receipt does not establish that the rendered window had settled when the exact row
and Next were sampled.

A Chromium control reproduced that failure when the filter was already selected and the exact row
or Next appeared after hydration. The witness now waits for the current member Board and records
the exact row, title link, empty state and exposed Next together. It follows only a valid Next in
the same filter and sort. On a miss, a bounded native comparison records whether the same filtered
window and the unfiltered starting page contain the question, whether the filter has a continuation,
and whether the original selected revision is still public. Six browser controls covered immediate and
delayed windows, member admission, sparse continuation, an invalid Next and a settled empty window.

B `mx7a0lnw-9dbbc4d2` completed the desktop keyboard walk on `7f1118243768`, including the selected
revision and exact Board return. On phone the native replies, Inbox return, settled Answered window and exact
row link all passed. The locator tap timed out before any recorded trusted touch or click. The URL stayed on
the Board with no Thread document request. The witness keeps the original tap and records the active phase,
fixed Playwright reasons, and before/after hit tests for the row midpoint and visible title. In 390-pixel Chromium
controls, interception by a row control or the shell, viewport and ancestor clipping, movement, and row
replacement each stopped input. The ordinary touch and keyboard controls reached the exact Thread.

Host B `mx7b6lts-70613cbf` on `d75563d96536` completed the native walk on desktop with keyboard and on
a 390-pixel phone viewport with touch. The phone's original tap recorded trusted touch and click on the exact
Thread link, one Thread document response with HTTP 200, and the exact conversation heading. Both walks
opened the originally selected historical revision and returned to the same Answered window and row. They
also returned through Inbox to the exact edited Post. The run settled at exit 0. The returned journal matched the settlement digest, and source and remote cleanup were
verified. The earlier phone tap timeout remains unattributed.

## CI-REALM-CATALOGUE-RETURN · Preserve a shared Catalogue when returning from a Book · routed verified

Opening Browse all works from a shared Catalogue fragment changed the selected Realm view to Home. The Book's
source link still reopened the exact Search with the right Realm. Closing Search then left the reader on Home.
On `6e0d7096f63c`, Browse and header Search preserve the Catalogue view in the outer URL and keep the same-visit
anchor when dismissing Search. Mounted navigation and adjacent handoff coverage passed 23 tests and 296 assertions.
The public `b64650e51ceb` Storybook exercised both the shared address and the explicit Catalogue tab at 390 and
1280 pixels. All four walks opened the same Book, returned to the same Search and revealed the Catalogue list
when Search closed. [Routed Storybook](https://storybook.rezics.com/?path=/story/realms-readers-across-languages--catalogue)

## CI-KEYBOARD-01 and CI-KEYBOARD-02 · Keep narrow-page keyboard focus visible · routed verified

Chromium Tab and Shift+Tab on the public Question Board story at 390×844 and 320×650 produced 30 and 25 fully
hidden content focus stops respectively. The Shell uses the live chrome bounds after a trusted Tab at phone
width to scroll document controls clear. Source `e3f8b582e14f` is on `dev`. The public Storybook replay on
`541e57685648` found the document controls clear in both directions and isolated the remaining obstruction to
the docked Editor Bold button. Editor published `db70e7e29b00` to place the docked bar above the greater of the
keyboard inset and the Shell navigation height. The public Storybook from that revision checked 121 stops per
width and found zero covered stops. Physical ArrowRight and ArrowLeft moved between Bold and Italic above the
bottom navigation in both directions. Intentional no-scroll focus retained the document and nested scroll positions.
[Question Board story](https://storybook.rezics.com/?path=/story/walks-community-question-board--author-accepts-and-replaces-answer)

## WEB-REALM-HOME-EMPTY · Find a discussion Board from an empty Realm feed · routed verified

`b76d680d0aa48` links the complete empty feed to Categories when the current projection contains a readable
public discussion Board. BrowserOS completed the public keyboard story to the exact Reading together Board.
A separate 390-pixel Chromium replay recorded trusted touch on Categories and the same Board link. The Board
showed the normal signed-out guidance to start a thread. The reviews-only control had no contextual discussion
link and exposed the review Board through Categories. Both checks used the committed public
Storybook fixtures at the pinned revisions. The current empty Realm story opens Categories. [Quiet Realm categories](https://storybook.rezics.com/?path=/story/community-realms-realm-directory--quiet-realm-categories)

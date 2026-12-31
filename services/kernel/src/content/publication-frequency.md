# Publication frequency review

The Content worker observes successful native first publications of openings and replies. It checks the routed outbox entry,
recorded account principal, and exact retained Post/Thread/revision before recording a Board observation. A draft or edit
does not create an observation. Current withdrawn, erased, or unavailable targets are skipped.

Six distinct first publications by the same account on the same Board in one aligned UTC minute create one review signal.
This is a frequency observation. It does not alter publication, grant, account standing, score, or report records. Existing
request budgets and Board slow mode independently control publication admission. Fixed minute windows can miss activity
split at a minute boundary. Activity distributed across multiple Boards does not contribute to a single Board's threshold.
A cross-Board detector needs its own platform authority and disclosure contract before it can access those observations.

Each delivery makes one exact source lookup and a bounded Board transaction. The HMAC key binds the account to the Board
without placing the account ID in the observation store. A window holds at most six distinct Post IDs, expires after 24 hours,
and is skipped if a delivery arrives after expiry. A window can emit only one signal. Identical delivery neither advances the
count nor changes which exact native event is retained. With a configured classifier, the same transaction marks a
new signal due for assessment if the source publication is less than 24 hours old. Replaying an event preserves the
signal's original eligibility, attempts and outcome. Enabling classification leaves earlier signals untouched.

A signal contains the Board, Post, Thread, exact first-publication revision, source event ID and time. The Board list needs
current sign-in, ordinary Board and exact target disclosure, the Board's current `moderation:read_reports` grant, and the exact
current Post placement. Paging uses a signed 15-minute cursor bound to viewer, client, authentication epoch, Board, scope,
requested state, and partition epoch. At most ten candidates and one lookahead are selected from the index keyed by Board,
review state, detection time and exact signal ID. A withdrawn or concealed candidate leaves a sparse page and does not move
the raw frontier backwards. The list returns no account identifiers, other burst members, reporter, or content bodies.

The existing list defaults to `state=pending`; `state=reviewed` retrieves previously marked signals within the same
retention window. The response names its state, each row's nullable review time and current Board write advice.
The exact `POST /v1/publication-places/{placeId}/moderation/publicationSignals/{signalId}:markReviewed` command keeps the signal's
ordinary Board, Post and revision disclosure and Board `moderation:read_reports` admission. It additionally requires
current Board `moderation:takedown` authority. Read permission alone gives no disposition authority.

The command changes one exact live signal from pending to reviewed under the original expiry and returns the Board,
signal and review time. Its native command receipt binds the principal, exact operands and original key. A current
caller may replay the identical request for the same receipt. A different key conflicts once the signal is reviewed,
and loss of current authority or signal disclosure prevents receipt lookup. The first transition records one native
`com.rezics.content.moderation.publication-signal-reviewed.v1` event under the Board write basis. It makes no report,
decision, notice or enforcement change. The classifier can still append its independent assessment while the signal is live.

The optional [classifier](moderation-automation.md) adds revision-bound classification and triage advice to the same Board signal.

Signals expire after seven days. The private worker prunes the indexed due windows and signals in Board-local
batches of up to 100. Due-index selection can step over fenced routes. A once-per-minute workflow gives the whole
sweep one 40-second deadline and bounds each table to 16 pages. Writes do not recreate expired counting windows. Delayed pruning leaves expired rows
inaccessible through the review endpoint.

## Event-time shadow comparison

A separate private worker compares a rolling window against the existing aligned detector. It has no Board API,
classifier handoff, review action, or enforcement. Moderators continue to use the exact existing Board signals and
review authority described above.

The shadow uses the exact UTC microsecond timestamp from the committed publication outbox. Observation admission
requires `0 <= database_now - recorded_at < 120s` under the Board group lock. Settlement uses database time minus
120 seconds, so an idle Board can settle after the grace period. Each endpoint `t` needs six distinct native Post
publications from one Board and account in `(t - 60s, t]`. A span of exactly 60 seconds is excluded. The worker
rechecks source receipt, account, Post, Thread, first revision, current placement and availability before counting
support. Equal timestamps settle together; the first qualifying terminal timestamp per UTC minute retains one
exact anchor, with ties ordered by Post ID.

DBOS wakes the durable due index every minute. Observation admission, the due marker, and the settled frontier
survive process restarts. Each Board/account group holds at most 64 canonical Post locators. The cap and the
15-minute backlog bound can exclude evidence. While that loss can affect a candidate, settlement reports the interval
as incomplete. When no current source can identify the account, cleanup retires over-age inputs using only coarse
backlog coverage. Late and future deliveries also have distinct coarse counters. Counters contain only the route,
hour, and reason. They record attempts and can include a replay. A private terminal-minute row keeps the shadow
outcome and a sample of the aligned minute at comparison time while its cell can still be retained. The aligned
worker can receive older deliveries after the sample. The two results therefore describe separate admission
envelopes. A missing private row does not establish silence. Raw observations are pruned after the last endpoint
they could support has settled. Comparison rows and coarse coverage expire after seven days.

Each shadow Board write first commits a private locator in the Account home and receives a permit bound to its
Board group and exact source or finalization basis, usable for at most 30 seconds. The native Access account-share
fence, Content erasure fence, and committed Access erasure obligation prevent new permits on a closed account.
The Board stores a shadow-specific HMAC. Only the Account-home erasure locator retains the account ID. Content
erasure blocks that Board group under its own write lock and purges observations and results in pages. The blocker
stays until previously issued permits expire. The participant can retry a fenced route and acknowledges completion
after the exact Board copies and Account locators are gone. Ordinary locator expiry cannot bypass an open erasure or
remove a locator for a live Board group.

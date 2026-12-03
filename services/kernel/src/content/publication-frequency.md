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
count nor changes which exact native event is retained. A callback for durable assessment work runs only after the signal
commits. A retry can enqueue the same stable signal after an interrupted handoff.

A signal contains the Board, Post, Thread, exact first-publication revision, source event ID and time. The Board list needs
current sign-in, ordinary Board and exact target disclosure, the Board's current `moderation:read_reports` grant, and the exact
current Post placement. Paging uses a signed 15-minute cursor bound to viewer, client, authentication epoch, Board, scope,
requested state, and partition epoch. At most ten candidates and one lookahead are selected from the index keyed by Board,
review state, detection time and exact signal ID. A withdrawn or concealed candidate leaves a sparse page and does not move
the raw frontier backwards. The list returns no account identifiers, other burst members, reporter, or content bodies.

The existing list defaults to `state=pending`; `state=reviewed` retrieves previously marked signals within the same
retention window. The response names its state, each row's nullable review time and current Board write advice.
The exact `POST /v1/boards/{id}/moderation/publicationSignals/{signalId}:markReviewed` command keeps the signal's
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

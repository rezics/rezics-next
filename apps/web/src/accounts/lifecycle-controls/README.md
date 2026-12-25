# Account lifecycle controls

Web review route: `/{locale}/platform/accounts/{accountId}`. The immutable ID selects one target; it supplies no
permission. The page uses the existing signed-in session and shared Origin/CSRF middleware. Requests and SSR are
private, no-store. No bearer, reason or command intent is put in a URL or browser storage. No account scan, handle
lookup, scope change, Auth writer or grant page is added.

The production-configured generated client calls the real private
`POST /v1/accounts/{accountId}/lifecycleReview` (`account.lifecycle_review`) with an empty body for selection.
Only its exact `account:suspend` / `account.suspend` or `account:reinstate` / `account.reinstate` pair enables
confirmation. The adapter exposes native current state/floor/fence separately from original outcome. Management
and generic viewerActions never authorize lifecycle controls. Healthy authenticated BFF reads retain their existing
null-CSRF support; the native read is a private bearer request. The deliberate write still uses the generated
`$suspend.post` or `$reinstate.post` colon method, exact reason, credential and original idempotency header.

The target and confirmation lead with the current display name and handle, or a localized name-unavailable label.
The acting account and the target have distinct short ID controls. Expand or copy either exact ID.
Show full identifiers if shortening would make the two indistinguishable. The final review retains
both full selectable IDs together with the captured target name and handle. Keep the consequence and
action together when focusing review. Focus the result with current status in view. Name the inline
request and technical disclosures. Leaving a recorded request loses its local copy and offers no replay.
Show the signed-in subject separately when available. A single available action names the form directly.
Only a choice between actions needs a selector. The final button names the frozen action. Focus the outcome
before the retained request or editable draft. Both intervention routes return to the exact ID in staff
search with a current accounts duty, otherwise to that account’s management page. Review captures a display-only
name/handle snapshot beside the immutable intent; later availability reads cannot relabel that confirmation or
supply authority. Confirmation shows the actual action, exact private reason and sign-in consequences. Technical
help and request details retain protocol, floor/fence, original-key and receipt information without leading the
decision or recovery text. Closing or reloading the page loses its in-memory copy; no persistence is added.

Review replaces the editable fields and focuses the captured request heading. Before dispatch, Escape in
the review and Back to editing restore the draft and focus its reason, falling back to the status when
editing is unavailable. After dispatch the original request has no local cancellation control. A recorded
receipt can coexist with explicitly pending effects. Loss of access withdraws the old identity and request.

Current account status uses only the admitted selection's state. Its shortcut focuses the existing observation
without reading or replaying anything. Check availability refreshes that observation independently of the
original result. An active state does not establish session validity, and a deleted state does not prove
erasure completion. The separate erasure reader requires its own authority.

## Departure

The shared Web departure owner protects a changed action, any nonempty exact reason, reviewed confirmation and
unresolved command; containing page owners present one Stay/Leave decision. Stay preserves input, focus and the
immutable command. Leave retires local continuations and ignores late responses without cancelling or undoing a
native effect. Reload/close warns only while this work exists. Untouched input and explicitly complete recorded
effects need no prompt; a receipt or selection read alone cannot establish completion.
Decision: explicit denial, sign-out, missing access, session/token replacement or target replacement revokes the old
review immediately; transient unavailability preserves its local recovery without granting authority.

A confirmed immutable intent stays in memory while sending and after response loss. Recovery attempts one current
native read before offering an identical replay, and checks current advertisement again before sending. A receipt
is reported only as recorded; it never proves current state, Auth cleanup or operator fanout completion. New effects
stay locked after recorded or uncertain responses. Native explicit `not_applied` responses are distinguished from
unknown outcomes. The page performs no automatic effect retry or polling loop.

## Native readback and remaining proof limits

Before a deliberate command, the data adapter calls the same private port with the immutable original
`{operationId,key,reason?}` in its body and exact original credential. Native current exact-action authorization
precedes receipt access. An already recorded original is returned without executing another command, even when the
current target state makes that action inapplicable. Otherwise only the exact current applicable advertisement
permits that deliberate request. After the one native command, one bounded readback resolves a lost native response;
there is no effect retry or polling. A received command result remains recorded if the current read fails. Keys and
reasons never appear in URLs, browser persistence, response echoes or logging added by this adapter.

Original status, current snapshot and effect observation are independent. The native reader checks complete original
principal/client/delegation/operand digest and source currentness; an unknown/missing receipt never proves non-application.
Operator reads corroborate actual continuation/page/completion and business receipts. Multi-page or unavailable
operands remain pending/unknown; Auth session cleanup has no installed terminal operand and remains unknown for
suspension. Access session-step authorization is reported separately and never substitutes for Auth completion.
Semantic account-agent synchronization also remains explicitly unknown for both operations. The port supports an
explicit bounded native operator page-key read; the adapter does not traverse it.
The page receives native facts and recorded outcomes through its unchanged data consumer. Keep the captured
identity, consequences, immutable intent, synchronous exclusion and conservative new-effect lock. Group target
identity, observed status and availability before the frozen review. From the result, a keyboard jump reaches
that status and the next Tab reaches Check availability. Missing state stays explicitly unavailable.
Technical details remain optional; current consequences and unresolved recovery remain visible.
A later BFF response loss remains uncertain until a supported explicit original replay/read can return a result;
a current selection read alone carries no original key and cannot resolve that result. Refresh loses the in-memory
intent. No automatic retry, custody proof or whole-feature completion is claimed.

The private route's complete call graph, exact primary-key/index bounds, SQL row/byte/statement limits and original
deadline are documented in Access's private lifecycle review section. Checked-in native client declarations include
this real mounted route and its shared projection contract; there is no fixture endpoint or generic public fallback.
The native transport/presentation fixture preserves human identity and exact intent assertions while replacing only
obsolete management/viewerActions expectations. Native acceptance and that fixture remain UNRUN; Web typing is
UNVERIFIED in this delivery.

## Stalled transport recovery

Review, dispatch and readback each allow ten seconds, following Web account management timing; the browser command
allows 35 seconds for these three phases and BFF delivery. Deadlines cover headers and body decoding even when the
transport ignores cancellation, compose caller cancellation, and release timers/listeners on settlement. Route retirement
cancels selection; component retirement cancels its active request without changing another review's operation.
A review timeout uses existing unavailable/retry wording. A possible dispatch or stalled readback stays uncertain with
the exact account, action, key and private reason retained; a received receipt stays recorded, never completed.
Recovery requires an explicit current review and deliberately reuses the original command; native original review
can resolve it before any dispatch. There is no automatic mutation replay or fresh key to escape uncertainty.
The native owner README linked by the assignment is absent on this base; existing generated lifecycle contracts are
consumed unchanged. Sources read: this page group, Web account management's read deadline, the lifecycle route,
generated client entry point and existing lifecycle presentation/transport tests. No reference-project source applies.

## Native fixture reconciliation

Accounts owns reconciliation of its lifecycle transport fixture with delivered private review/readback ports.
Preserve security, current credential and key, uncertainty, explicit `not_applied`, effect-count and first native
lifetime-cleanup assertions. Presentation changes authorize neither a second lifecycle writer nor a Web retry that
substitutes current observation for the original effect's outcome.

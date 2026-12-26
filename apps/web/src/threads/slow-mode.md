# Board slow mode

Content owns the posting interval, eligibility times, moderator exemptions and the setting command. Web shows that
policy beside writing and offers the setting to an admitted moderator. Mute, block, penalties and watch are out of
scope.

## Units

The native interval is any whole second from `0` (off) through `86400`, default off.
Decision: retain preset choices `0`, `30`, `60`, `300` and add the current nonpreset value to the controls; do not expose free-text changes yet. It covers successful new threads and replies by
one account on one board, including drafts and revisions. Failed writes and receipt replays do not start a cooldown. Current
board-curation authority exempts the moderator; Web never invents that exemption locally.

## Eligibility display

New-thread and reply composers show the posting interval and any known wait near the submission controls.
Whole minutes and hours use localized units. Nonpreset intervals retain their exact duration in seconds.
Loading, denied or unavailable advice leaves the writing area clear. A ready writer needs no permission reminder.
A 429 `Retry-After` on submit takes precedence over older advice and updates the displayed time. Countdown
expiry never proves permission, submits a draft or starts a retry loop. After a rate limit, Retry takes the place of Send for the same destination.
Only a deliberate submission asks the server to check again. Switching to an account draft retains the draft action. Waiting keeps the unsent draft and existing
departure protection. Uncertain submits keep the original command identity.

Thread advice and point reads share one display. While a refusal is present, its supplied retry delay sets both
the timestamp and remaining seconds. Missing refusal timing stays unknown. A pending reservation can include a
short retry hint even when the interval is off. It remains pending until a fresh observation replaces it.
Countdown ticks update the timer quietly. Expiry invites a manual retry and never submits or refreshes a draft.

## Private caller retirement

Eligibility and setting reads are private to the mounted source, selected thread and parent, locale, credential mode,
signed-in viewer, CSRF token and component lifetime. Account or session generation changes, route/source or selection
replacement, locale or credential-mode changes, and unmount retire in-flight work. Returning to a route starts a new
visit key, so late results cannot populate the returning visit. An uncertain setting command retains its original
sender, CSRF token, credential mode, interval, scope and idempotency key for an explicit same-command retry.

Decision: slow-mode visits consume the shared browser session observation and reader address lease; equal session
replacement, fetching and invalidation retire the original visit, including transitions batched before React renders.
Current inspection cannot acknowledge an original command. Source-object replacement still requires the caller's
original source identity in addition to its selection scope.

Decision: private slow-mode reads bind to their supplying source and exact selection owners; source replacement,
owner invalidation and A-B-A selection permanently retire the prior visit.

## Native refusal recovery

A cooldown refusal keeps the draft and shows the retry time when supplied. The composer keeps its refusal and
explicit retry action even without a deadline. A pending reservation from a point read offers a manual refresh.
Unavailable moderator settings offer their own read retry. Denied setting admission hides the setting form.
An unknown setting command retries the exact original sender, credentials, key and interval.
A definitive conflict requires an explicit current-state review before a new intent. Review clears the rejected
selection so the newly read interval is selected. A denied change removes the editor for that visit.
The explicit resend action repeats the uncertain change, while the
read retry only reloads advice. Browser clocks never grant sending authority.

## Board reading after a setting

Decision: an acknowledged interval change refreshes active same-Board, same-account and same-credential point advice through the existing queries, preserving each composer's draft and command identity. Each reader obtains its own native exemption and eligibility; the setting response never supplies another reader's admission. Replacing the policy source retires its old controls. Native security episodes remain internal; the installed policy DTO is unchanged.

An applied interval change reconciles the current board reading without repeating the setting command. Slow mode does
not increment Content's pin revision; the current cursor remains usable unless a separate pin change invalidates it.

## Remaining producer binding

Web binds the installed `KernelClient['publication-places']({ placeId })['slow-mode']` methods through the
Realm publication control port. New threads, replies and revisions distinguish `board_slow_mode`, with its required
`retryAt` and `intervalSeconds`, from `rate_limited` on HTTP 429. Both can carry `Retry-After`.
Only a valid original PUT body with the requested interval acknowledges the command. A malformed or opposite successful
body remains unknown; no GET follows PUT to infer acknowledgement. Point readers preserve pending independently of
countdown advice. Reads reject missing fields, wrappers and aliases instead of inventing an off policy.

Reference observations: `legacy-final:apps/web/features/feed/reply-composer.tsx` preserves a draft and reply parent
across refusal; `/home/edge/projects/rezics/rezics/apps/web/features/following/components/follow-button.tsx` separates
status failure from mutation pending and opens explicit settings. These were source comparisons, not rendered parity.

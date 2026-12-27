# Container lifecycle caller lifetime

The default Realm panel binds one mounted visit to its original target, signed-in subject, CSRF token,
locale, QueryClient session source and cache revision. The session cache is observed directly so same-account token
replacement and batched away/back updates retire the visit even when React renders only the final value. Replacing the
QueryClient, losing readiness, changing target or locale, and unmounting also retire it. A new visit starts with a new
authoritative read and never inherits the prior visit's command.

The live adapter closes over the captured CSRF token. It never reads the imperative latest-token getter when sending.
The controller checks visit ownership before queued reads, changes, post-change reads and destination reads, then checks
again after every await before publishing state. A late removal cannot restrict a replacement parent, and a late
restore cannot disclose a destination. StrictMode effect replay advances the operation ticket so earlier promises
remain obsolete while the reconnected caller can continue.

On the recovery page, show the exact Realm reference only after a successful read. Offer Restore only when
that read permits it. Hide the pre-command state while the restoration result is unknown. An explicit refresh
can show the current state alongside an uncertain result. Only a confirmed restoration followed by a successful
destination check offers a link to the restored page.

An uncertain command remains immutable and retryable only within its original live visit. Its key, action, target,
context, head, version and reason are reused exactly. Injected adapters keep their fixture contract and receive a
target, locale and mounted-connection lifetime without requiring a browser session cache.

The browser caller owns this binding; the native lifecycle reader, command and independent destination reader remain
the authorities. The lifetime adds no request, poll or sweep.

A validated removal acknowledgement immediately marks its exact submitted reason as the saved baseline, and explicit page Leave retires every lifecycle caller before independent follow-up reads can publish, even after acknowledgement releases departure protection.

## Restore from a removal receipt

Group the name already visible to the manager, the confirmed target's full copyable ID and the private
recovery link in the removal receipt. Ask the manager to keep these together privately. The name belongs
only to the admitted management visit. Show Restore directly only after the same visit's fresh read
returns a removed Realm with restore advice. Waiting, unavailable and read-only results offer no restore command. Acknowledgement
alone never grants it. Cancel returns focus to Restore without another read or write. Confirm uses
the freshly read head and lifecycle version with a new request key. Refusals and conflicts still
require refresh and explicit review before a new request.

An isolated departure dialog distinguishes a draft or confirmation from a command that may already have
applied. Stay keeps the current review or pending command. An existing page owner still coordinates
departure for the whole page.

Keep the submitted reason in a read-only disclosure through restoration in this visit. Do not fetch it
on a new visit. A restored page link still needs its own successful destination check.

## Private Realm recovery

The removal acknowledgement links to the localized recovery address for the Realm ID. The signed-in
route accepts only the Realm kind and UUID. The URL carries no title, public address, Context, reason
or draft. Your Realms is always the way back to the membership list. A fresh authorized read supplies
the lifecycle state and permits showing the reference. A denied visit offers only a new check and return.

Show Restore only with current advice for a removed Realm. Put the full authorized Realm ID in the
confirmation. Ask the reader to match it against the removal receipt and cancel if unsure. Explain the
effect of restoration and the separate page access check. Focus Cancel first.
Cancel returns focus to Restore. Recovery rejects removal advice. After a conflict, require a fresh
read and deliberate review before a new request. For an unconfirmed restoration, offer a read-only
refresh first. Even an active state cannot confirm the request. Explicit retry reuses the original command.

Show a confirmed restoration immediately while checking the destination. A fresh same-target active read
must match the restored head and successor lifecycle version. The destination reader verifies current
Realm access and rechecks the revision and ordinary read. Both reads must agree on the Context.
An explicit null skips editorial checks. A configured Realm also requires current access to that exact
Context, including Global. Missing or denied reads never count as an unconfigured Realm.
Only a confirmed destination supplies Open restored page. A withheld destination leaves the receipt and a refresh action. Refresh never replays
the restoration or guesses a public address.

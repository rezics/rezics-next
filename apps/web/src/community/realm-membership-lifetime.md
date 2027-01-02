# Realm membership caller lifetime

RealmMembership and BoardStartThread share the compatible `['realm-membership', realmId, subject]` cache key. The
two-argument `realmMembershipQuery(realmId, subject)` remains available for existing bootstrap and server fixtures.
Browser callers pass a caller binding made from the existing QueryClient session cache, Realm, subject, CSRF
readiness and component lifetime.

The binding observes session-cache notifications directly. A state, subject or CSRF change advances its monotonic
revision even when several changes are batched before React renders. A changed revision retires reads already queued
for that caller and cancels only the exact standing query they own. The mounted membership host starts a fresh standing
read for the current caller when that revision no longer owns the shared cache. Bound reads check again after the deferred import,
immediately before the native standing read, and after it. Their results are tagged to the revision that completed the
read, so previously cached standing cannot expose a membership action or Board entry after an observed transition.
Bootstrap data remains usable until this browser has observed a transition. Hydrated standing stays visible before
the caller is command-ready; a remount with current standing does not refetch. `realm-participation` pins that
first-paint edge and the failed-journey retry that reads standing without resending the command.

A signed-in nonmember viewing the protected admission notice can reveal their own Account ID for private
sharing with a Realm owner. The current Realm reader and session subject must agree. The field uses that
subject only when it matches the [Members inspection format](members/page.tsx). Opening the disclosure
performs no lookup or membership action. **Copy account ID** writes just the revealed identifier
after checking current standing. The field stays selectable if the browser refuses the clipboard
write. Closing or retiring the disclosure drops feedback from an earlier attempt. **Check membership** closes the
disclosure and rereads the current Home through its session query or route loader. Only the resulting Home
determines standing and visible content. The disclosure belongs to one visit and caller, so admission, retirement
or an account switch clears the displayed ID.

Membership command attempts keep their original action, idempotency key and CSRF token. A later explicit retry keeps
that immutable intent; it never substitutes the replacement token. The retry itself must have a current caller and
current native standing. Results, refresh rounds, leave checks, My Realms and Realm follow invalidations and router
invalidations all stop when that caller retires. An obsolete leave command with no observed result remains uncertain;
an obsolete accepted response cannot start a refresh cycle, and an obsolete failure cannot be described as refusal or
success. Retirement cannot establish whether the remote command was applied.

An accepted leave may use the current member/participation reader to display the latest standing while it remains
pending; no workflow-status endpoint is available or used. A lost leave response checks standing once. A later standing of `none` does not prove that an uncertain
original write succeeded and does not release its key. Only an accepted command followed by the existing current
standing settlement can complete the accepted UI; uncertain retry reuses the same command, key and credential.

A lost Join response checks personal standing before offering an exact retry or discard to a remaining
nonmember. A definite refusal that requires ownership transfer, or a closed admission policy, leaves a
deliberate check for after those circumstances change.

The standalone personal membership reader checks an accepted command at delays 0, 500, 1500 and 3000 ms. An
authority transition retires that cycle without restarting it. A fresh standing read is required before current
controls or Board admission are exposed again. None of these reads changes Realm following.

Native Home commands store acknowledgement on the original attempt together with the visit's source identity. A
same-source admitted refresh may complete once when that membership result follows the acknowledgement; a first paint
before the replacement lifetime connects, or a same-identity Home that has not yet admitted the result, waits instead
of retiring. The original host invalidates My Realms once. Home uses the same session query or route loader
that supplies the page. This applies on About and other views of that Home too.

An accepted Join or Leave checks Home immediately, then after 500, 1500 and 3000 ms if still pending.
The command owns this budget across same-source refreshes. Checks pause when hidden or offline.
A failed check or the end of this sequence keeps the acknowledgement and offers **Check membership**.
No read retries the write, renews advice, opens Getting started or infers a follow while waiting.
A missing acknowledgement checks standing once. That observation cannot confirm the command.
A changed Home source or a session change stops automatic checks. Keep the original Join for exact retry
or discard in these cases. Other query
notifications only release settled reads. The [Join stories](../stories/realms/membership/realm-join.stories.tsx)
contrast delayed publication with a lost acknowledgement. The native visit also checks the original discussion
and return using an independent reader.

An explicit keyboard membership operation hands focus to the named membership summary only after its current caller settles into admitted standing and its control disappears; a surviving control keeps focus, and pointer use, focus movement or caller retirement cancels the handoff.

The membership host is a sibling of the Follow presentation. Resolving that independent edge may
replace its menu tree. It cannot remount the membership summary, interrupt the bounded read of the
new follow or retire the guide. Only an observed follow displays the notification control.

## Getting started

On either Realm Home route, **Getting started** opens in place after an acknowledged join and a fresh Home
observation confirm membership and participation. Returning members can open it on its own row below the Realm actions. The guide
leaves focus with the membership or shelf controls. Pending decisions and unresolved commands keep it hidden.

The guide leads with the discussion or start action. Keep the introduction preview on pages where
the reader cannot already see it. Link to the full text and any available rules in About.
It distinguishes missing rules from unavailable rules. The catalogue link follows the Realm's configured
Context. The first titled discussion with a readable opening revision in Home links back to that Realm.
When Home supplies no such discussion, **Start a new thread** opens the existing destination check.
The editor still requires its own permission. Opening the guide performs no additional read or write.

The current session, Home observation and membership caller own the disclosure and its links. A replacement
read, account change, leave or retired Realm clears the previous guide. If participation becomes unavailable
or denied while membership still stands, describe only the participation problem. **Check membership** on Home rereads that page without resending Join.

### Leaving from Realm Home

A current leave response with an explicit `not_applied` effect releases the saved command. The refusal belongs to
the current caller and Home observation. Only the exact last-owner problem establishes that another eligible owner
is required. Review access still checks its own permission. A membership check refreshes Home without sending leave.

An unknown effect retains the exact retry. After acknowledgement, check standing while awaiting an
admitted result from the same source. The original source replacement and session retirement rules still apply.

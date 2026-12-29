# External identities

Settings and the bot's private [claim flow](../../../../../docs/products/community/posts.md#claim-a-telegram-post)
open the same localized page. Sign-in and account creation return only to that page.
The current session controls the workspace, including the confirmation dialog.
Replacing or invalidating it cancels outstanding work and removes private results.

The [Telegram return](../../session/telegram-callback.server.ts) goes through the Worker before rendering. A two-minute HttpOnly cookie
keeps the authorization code on the server. The server function requires the tab's original
state, active viewer and session CSRF protection. Kernel owns [provider setup](../../../../../services/bot/README.md#allow-claims-across-groups),
proof checks and the link version. An interrupted exchange requires a fresh login if refreshing
the current status shows no link.

The review lists one bounded page at a time. Each confirmation binds one link, thread, post
and original revision. Empty pages can still have a continuation when a post became unavailable.
After a lost acknowledgement, refresh status and review the remaining posts before retrying.
See the [account stories](../../stories/account/settings/external-identities.stories.tsx)
for signed-out, disabled, linked, second-page and lost-response states.

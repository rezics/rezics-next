# External identities

Settings and the bot's private [claim flow](../../../../../docs/products/community/posts.md#claim-a-telegram-post)
open the same localized page. Sign-in and account creation return only to that page.
The current session controls the workspace, including the confirmation dialog.
Replacing or invalidating it cancels outstanding work and removes private results.

The [Telegram return](../../session/telegram-callback.server.ts) goes through the Worker before rendering. A two-minute HttpOnly cookie
keeps the authorization code on the server. The server function requires the tab's original
state, active viewer and session CSRF protection. Kernel owns [provider setup](../../../../../services/bot/README.md#allow-claims-across-groups),
proof checks and the link version. An interrupted exchange checks current link status once.
If the account is unlinked, linking requires a new Telegram login. A link observed after a lost
exchange needs a deliberate review before displaying its private posts.

The review lists up to five posts. A page can pass three empty native batches on the same link
within a shared 15-second deadline. Its UUID seek must move strictly downward. Stop on any posts,
expiry, denial or missing continuation. Previous revisits a displayed position. Claiming the last
visible post follows the offered continuation once and keeps the confirmation visible.

Each confirmation binds one link, thread, post and original revision. A missing response checks
the same account and session once, then reads the previously opened contribution page only if
the link version still matches. A changed link requires explicit review. A missing post cannot
confirm a transfer. Only a fresh confirmation may claim a post or unlink. Never repeat an
authorization callback, claim or unlink automatically.
See the [account stories](../../stories/account/settings/external-identities.stories.tsx)
for signed-out, disabled, linked, second-page and lost-response states.

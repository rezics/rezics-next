# Settings

Start at [the Settings workspace](settings-page.tsx). A section can be visible
while an individual operation is still unavailable. For a change, identify the
signed-in viewer, the account or resource being edited and the current advice
for that exact action.

Settings and Inbox [observe the installed browser session](ports/session.ts).
Features such as proposal recovery use the [same session owner](settings-session-owner.ts)
to retire stale private reads without loading the Settings shell.

| Task | Guide | Main code |
| --- | --- | --- |
| Find a section, switch panels or leave safely | [Navigation and recovery](navigation.md) | [Finder](section-finder.tsx), [draft state](settings-draft-state.ts) |
| Restore items or empty Trash | [Recovery and retention](data-access.md#trash) | [Panel](trash.tsx), [authenticated transport](trash-actions.ts) |
| Change a public profile, avatar or activity setting | [Profile and public view](profile.md) | [Profile model](profile-model.ts), [avatar](profile-avatar.tsx) |
| Request verification or representation | [Applications](verification.md) | [Verification](verification.tsx), [recovery](verification-recovery.ts) |
| Control online status, activity indicators or anonymous counts | [Presence privacy](privacy.md#online-status-and-activity) | [Account controls](../accounts/presence.tsx), [Presence](../presence/index.ts) |
| Set Collection visibility, Shelf defaults or Reading preferences | [Privacy and reading](privacy.md) | [Library adapter](adapters/library.ts), [preferences](reading-preferences.ts) |
| Follow a notice, change delivery or remove a watch | [Notifications and subscriptions](notifications.md) | [Notifications](notifications.tsx), [watches](watches.tsx) |
| Manage accounts, reach Auth or sign out | [Account safety](account-safety.md) | [Account controls](account-safety.tsx), [Accounts adapter](adapters/accounts.ts) |
| Inspect contributions, export data or manage game and publishing access | [Personal data and access](data-access.md) | [Account export](account-data-export.tsx), [game saves](adapters/game-saves.ts) |

See [recovery language](recovery-language.md) before changing retry prompts.
A command receipt describes the original action. A fresh read describes the
current state. A failed refresh cannot turn an acknowledged save into another
command or certify an uncertain one.

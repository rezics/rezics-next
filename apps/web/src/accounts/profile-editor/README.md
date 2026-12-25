# Account-specific profile editor

Settings opens `/{locale}/accounts/{immutableAccountId}/profile` through `accountProfileHref` only after
checking the selected account's Profile action. The read-only management page offers that account's Settings
options. Membership and Auth actions supply no Profile grant. The editor has one return to the same
`/settings?managedAccount={immutableAccountId}#account` through the shared departure decision. A direct visit
uses that same return. Keep verification, credentials and the account directory out of the editor.

On desktop and phone show the current name, managed status and inspectable immutable ID above the form.
Use the saved account portrait and name for both the header and the confirmation. Show edits separately.
A long name fits two lines with the full name in the identity panel. The confirmation keeps the handle
when available and supports inspection and exact copy of the short reference.
With no display name use the admitted handle as the name, including during confirmation.
The native editable read alone supplies the public handle. A canonical handle opens the published page
separately so editing can resume in place. Only the signed-in subject can open the existing signed-out
visitor preview. All admitted targets, including handleless accounts, can preview local changes independently.
The [Accounts comparison](../../../../../docs/research/accounts-design-agents-profiles.md#existing-research-and-primary-source-additions)
(2026-10-31) distinguishes GitHub's authenticated edits from public reads and Mastodon's public markings
from authority. Here a draft, a published address and an approved change have three different sources.

The header link and signed-out preview require the address and field advice from the same accepted native
read. Withdraw both during save, unresolved delivery and readback. After Saved, move the public link to
the start of the confirmed section so it follows the section's return focus. Use the current handle even
if another operation changed it. A later draft keeps the published address in the header and drops the
saved action. No public link is available for a handleless read.

[Media uploads](../../../../../services/kernel/src/content/README.md) always target the signed-in account.
When editing another account, omit the personal upload check and file chooser. Profile advice can still
allow removal of its existing image. Undo preserves other edits and the saved portrait stays visible until
the command is confirmed and read back.

Keep the profile and public activity forms on one mounted editor. A keyboard jump reaches the activity
choices without losing text or an image selection. Confirm the current target and only the selected changes,
including cleared fields and lists being hidden. Cancellation resumes the initiating control. An uncertain
save can show its original changes separately from later edits while the current read remains admitted.
If the read fails or access ends, withdraw identity, previews and change details together. Review adds no
reads or persistent storage and examines at most five links, four public lists and one speaker choice.

The browser creates a new editor per target, viewer and session CSRF identity, without a shared profile cache.
Each committed browser session result or query-client replacement retires the previous editor, even when viewer
and token are unchanged; ordinary cache notifications preserve the draft.
The cookie BFF uses the server-held authenticated viewer, rejects bearer replacement and binds every read/write
to that viewer. Private native editable GET supplies the actual profile, including handleless targets and Content
avatar summaries. Its advice binds viewer and target independently; a delegated viewer is not the edited account.
Every dispatch rereads native field applicability and the admitted public-view flags for the selected target; an
unadmitted whole patch stays unsent. Advice preflight and PATCH share one ten-second wait, and private setup or
serialization failures use the shared plain failure envelope while Router control flow still throws.
Native GET and PATCH evaluate existing current profile authority; the website does not request
additional scopes. A denied native read shows refusal, including when current consent lacks `account:update`.

Profile and public-view changes each require explicit confirmation for the selected immutable account. PATCH
acknowledges only the immutable command. The shared editor performs CURRENT GET readback before Saved and retains an
unknown attempt with its original credential, key, version, intent and body. A matching current projection is neither
acknowledgement, denial nor commitment. Independent current reads, later drafts, remounts, exact-original retries and
session retirement remain distinct. Every retry rereads exact current native operation advice before sending the same
original body and Structured Field command key; a different current value requires review.
Failed readback keeps acknowledgement or unknown delivery visible without revealing the retained draft; read
recovery never replays an acknowledged command. Departure uses the shared profile draft/command navigation decision.
Read recovery presents the editor's captured Retry-After deadline through the public `settings/ports/profile-editor` retry
hook; the disabled reload control becomes available at that deadline without starting another read.
The shared editor takes `SettingsAmbient` from composition (`SettingsAmbientProvider` in `settings/adapters/ambient-view.tsx`); this route binds the same
adapter and does not acquire `Date.now` or UUIDs in the constructor. Session observation identity uses `ambient.id()`.
Missing real `KERNEL_ORIGIN` is unavailable, including development; the editor never consumes the fake kernel.

Profile reads and saves use Web’s ten-second deadline through headers and body decoding, composed with caller cancellation; a timed-out PATCH retains its exact command and draft for explicit recovery, and only a fresh account-bound read confirms current state.

Settings owns the consumed account capability in `settings/ports/accounts.ts`; its ordinary route binds this feature's
exact-account address, without importing this page into Settings. The delegated route supplies the actual Profile
presentation through `settings/ports/profile-editor-view.ts`. The editor, private reads and writes consume only the
narrow `settings/ports/profile-editor.ts` owner contract instead of Settings private cards, navigation or write modules.
The installed native GET remains authoritative for the selected immutable account and the current actor independently.
The [routed stories](../../stories/account/profile/profile-editor.stories.tsx) exercise a delegated return,
separate approvals, original retry, denial after acknowledgement, limited fields, long labels and visitor preview.
Integration owns native, browser and growth acceptance.

`ports.ts` describes the delegated runtime without importing session or request implementations. Route composition
installs `adapters.ts`, which owns query-client observation identity, committed-session revision, attachment custody and
native server-function IO. Every new committed session result or client replacement still remounts the editor; ordinary
cache notifications retain the draft. The page itself consumes the runtime and presentation supplied by the route.

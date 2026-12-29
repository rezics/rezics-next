# Open an Atlas while playing

Open a game in **Installed** and choose **Atlas**. Each installation keeps one shortcut on this device.
Two editions of a game can open different revisions, even when both have the same REZICS Subject.

The [terminal host](../../../apps/library/backups.md#review-an-installation) can inspect a saved link
with `read-game-atlas` and the precise instance ID. It leaves the reader closed.

1. Choose **Find atlases for this game** to browse the linked Subject in your browser. Without a
   Subject, **Browse atlases** opens the gallery. You can also start with a link someone shared.
2. Open the revision you want in the reader. Choose the sheet, time, branch, marker or visible layers
   you want to revisit and copy the reader link. Paste it into **Atlas link** and choose **Save link**.
3. Choose **Open Atlas** on the game page or use the Atlas destination in the active game's
   [Overlay](../../../apps/overlay/README.md). Both open that revision in the browser. Use the reader
   to choose an account and playthrough. Access depends on the current browser session. If the reader
   cannot show that revision, check the account and access or choose a different link.
4. **Edit link** replaces the shortcut after you save. **Forget link** removes it from the game and
   Overlay. These changes apply during play and leave the map and exploration history alone.

Saving, editing and forgetting work offline. Launching a game never contacts REZICS for this shortcut.
The normal launch and the tracked handoff both prepare the Atlas destination. When tracking loses the
process or needs a manual close confirmation, the Overlay drops the destination. The installation's
shortcut stays available from the game page.
Opening the browser requires a connection and leaves the Library connection mode unchanged. Archiving moves the
shortcut with the installation. Restore the same installation to get it back. Changing its Subject
changes the gallery search only.

## When the selected revision changes

If the saved view changes while **Open Atlas** has keyboard focus in the active game,
Launcher moves focus to **Game links**. In Overlay, focus returns to the game title.
Both show a short notice. Press **Tab** to choose again, check the revision on the
button and press **Enter** to open it. If the shortcut was removed, choose another
link or save a new shortcut on the game's **Atlas** tab.

Try saving a second marker on the same map at revision 8 while **Open Atlas · r8** has focus.
The button still says **r8**. The notice explains that the view changed. **Enter** should do
nothing until you choose again. An unrelated panel update keeps the current choice.

## What stays on this device

The [host](../../../packages/launcher-core/src/game-atlas.ts) keeps the local instance ID and a validated
reader address in the instance's `atlas.json`. The shortcut is visible to anyone using that local
Library profile. There is no account binding, save inspection, progress upload or device authorization.
The gallery uses the current Subject ID when linked and never searches by local name or path.

Only exact reader links on `https://rezics.com` are accepted in production. Local development can use
the configured loopback HTTP site. The host preserves the link language, uses the desktop language
for discovery, and rejects credentials, fragments, unknown or duplicate fields and links to the latest
revision. Select a sheet before copying a marker or layer selection.

The host checks the active installation and the saved selection before opening the browser. Overlay
gets the destination ID, a revision label and a number valid within the live game session. The number
changes with the saved shortcut. Both clients send it back to retire queued requests for an earlier
view. The address and the local file version stay with Launcher.
Launcher resolves the address again from local storage. A damaged link cannot block game startup.
Replace or forget an invalid link on the Atlas tab. If the link changed elsewhere, reload it before
editing again.

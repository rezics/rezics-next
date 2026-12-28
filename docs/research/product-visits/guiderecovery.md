# Where can a player recover a guide after Overlay closes?

[Current contract](../../products/applications/overlay.md#open-the-panel)

Show the last failed browser request beside the active game's current links in
Launcher. Leave focus with the player. An Atlas can change while a game runs,
so the useful next choice is the revision offered now. Replaying the old address
could send a player back to a map they deliberately replaced.

## Who can tell what happened?

[Steamworks](https://partner.steamgames.com/doc/api/ISteamFriends#ActivateGameOverlayToWebPage)
describes passing a full address to a browser inside the Steam Overlay.
The method returns `void`. The public contract gives the game no page-load
result. It does not establish what Steam shows when a page fails.

The REZICS [panel](../../../apps/overlay/ui/main.tsx) sends a destination ID.
The [Windows host](../../../apps/overlay/src/windows.rs) checks the opening,
window and session, sends the permitted choice and hides the panel. The
[Launcher bridge](../../../apps/launcher/src/main/overlay-bridge.ts) requires
the current attachment and a listed destination. [Launcher core](../../../packages/launcher-core/src/index.ts)
resolves the link and checks the session again. Either resolution or the
[Electron handoff](https://www.electronjs.org/docs/latest/api/shell#shellopenexternalurl-options)
can fail after the panel is gone. A resolved handoff tells Launcher nothing
about sign-in, access to a revision or whether a page loaded.

[VS Code 1.101.2](https://github.com/microsoft/vscode/blob/1.101.2/LICENSE.txt)
(MIT) handles [failed link resolution](https://github.com/microsoft/vscode/blob/1.101.2/src/vs/editor/contrib/links/browser/links.ts#L221-L265)
with a warning for a missing link and includes the address in an invalid-link
warning. Its [external opener chooser](https://github.com/microsoft/vscode/blob/1.101.2/src/vs/workbench/contrib/externalUriOpener/common/externalUriOpenerService.ts#L197-L236)
also treats cancellation as a reason to stop. These are separate decisions
about resolution and choice. Keep the short warning and explicit next action.
A map address may include a marker, branch and layers. A destination name gives
the player enough context without displaying those details or an operating
system error. These observations come from public documentation and source.

## Try two requests for the same game

In Launcher's [Overlay Link Recovery example](../../../apps/launcher/src/renderer/library/shelf/installed-games.stories.tsx),
Harbor Pilot is running and Atlas failed to open. In a compact preview choose
**Show active game**. Choose **Open Atlas · r8**. The example withdraws that
link. Pressing Enter again should leave the remaining choices alone. Tab to
**Find guides** and open it. The message clears and the Overlay shortcut
stays available.

In a separate synthetic visit, a second guide request succeeded before the
first was rejected. Matching the game and destination alone would have
shown a false warning. [Launcher](../../../apps/launcher/src/main/session-links.ts)
keeps one attempt in memory shared by both entry points. A new choice clears
the warning. Losing the tracked process also retires the attempt, even when
the same session awaits manual confirmation. A renderer can read the current
warning again without a stored history, new browser call or agent grant.

## When to keep recovery in the browser

Suppose revision 8 opened and asked the player to sign in, then the installation
switched to revision 10. Choosing the current Atlas in Launcher would open the
wrong revision for someone finishing the original route. Continue in the first
browser tab and resolve access there. Only the browser can explain that result.
The synthetic visit exercised the React controls and request ordering with a
substitute handoff. Native focus transfer and external page loads remain outside
that evidence.

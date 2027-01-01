---
title: "Overlay"
description: "Check a game panel, open a related link or keep the shortcut visible while playing."
---

Overlay is the Windows x64 companion to [REZICS Library](library.md), currently in
development. Start a supported windowed or borderless game with [Launcher](launcher.md). The
panel follows that game's window. You can use the local controls without finding
the game in the Catalogue.

## Open the panel

For controller access enable **Use controller in Overlay** in Library under
**Settings → Controller**. This requires a tracked game and an XInput controller.
Protected launches and games with manual closure have no Overlay. With the game
in front, hold **View + Menu** for one second and release. Use the D-pad to move,
**A** to choose, **B** to return to the game and **LB/RB** to scroll. Button swaps
and larger controls follow Library settings. The game can also receive these inputs.
With multiple controllers use the first connected XInput slot. If focus changes or
a controller disconnects, release all buttons before resuming.

With the game in front, press **Ctrl+Shift+Space** or the shortcut you chose in
Library. Focus starts on the game title. **Tab** moves to **Return to game**.
**Shift+Tab** goes straight to the last control. Keep pressing either shortcut
to cycle through the panel. Press **Enter** or **Space** to choose a button.
When the content area has focus, use the arrow keys to scroll through extension notes.

Under **Open in browser**, choose an available destination such as a guide or
the game's Atlas. The destination checks access using your browser session.
If the selected link disappears or its Atlas revision changes, focus returns
to the game title. Press **Tab** to choose again. Check the revision on
**Open Atlas** before pressing **Enter**.

If the panel closes and the link fails to open, check the active game in
Library. If the sidebar is hidden, choose **Show active game**. Choose **Find guides**
or another available link. Check the revision before opening the Atlas again.
In offline mode, switch online to see the links in Library. You can also
return to the game and use your shortcut to reopen the panel.

If the browser opened but asks you to sign in, continue in that tab.
Restarting Overlay won't change your browser access.

Press **Escape**, use the shortcut again or choose **Return to game** to close
the panel and return to the window you opened it from. Switching to another
window closes the panel and leaves that window in front.

## Keep the shortcut visible

Choose **Pin compact view** to leave the title and shortcut on screen. Clicks pass
through to the game. Use the same shortcut to reopen the full panel.

Minimizing, switching windows or opening a game prompt suspends the pinned view.
Return to the original game window to see it again. Closing that window clears
the pin.

## If the shortcut does nothing

Restore the game window and finish any prompt first. A pinned view only reopens
on its original window, even if another window belongs to the same game.
Without a running game that Launcher can track, the shortcut leaves the current
window alone. This includes sessions that require manual confirmation.

Check the active game in Library. If Overlay is off, turn it on in
**Extensions**. If the shortcut is busy, choose another **Overlay shortcut**
or free the shortcut and select **Retry Overlay**. If Launcher reports a
WebView2 problem, follow its runtime instructions and retry while the game runs.

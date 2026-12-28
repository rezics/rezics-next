# Can a writer stay with an unfinished memo on Desktop?

[Current contract](../../../apps/desktop/README.md#leave-a-web-window)

A writer types a tide reminder in Notes, tries to switch to Compare and
changes their mind. The test of **Stay** is the next keystroke. It should
continue the same sentence. A second request for Compare must still find
a real comparison window or open one.

## The decision belongs to the editor

[Web authoring](../../../apps/web/src/threads/authoring-departure.tsx)
already asks before an in-page change would retire a draft. It also
prevents a document unload while a decision is needed. Desktop owns the
window that hosts that document. A different window might be showing a
saved note, the sign-in page or a comparison in progress.

- [Joplin’s note history](https://joplinapp.org/help/apps/note_history/)
  describes periodic revisions. The desktop app separately
  [asks the renderer about closing](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-desktop/ElectronAppWrapper.ts#L434-L495)
  and distinguishes a window hidden in the background from a real exit.
  [Joplin Desktop 3.8.6](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-desktop/package.json#L1-L31)
  uses AGPL-3.0-or-later. A periodic revision cannot cover the first
  sentence of a memo that has never been saved.
- [VS Code Hot Exit](https://code.visualstudio.com/docs/editing/codebasics#_hot-exit)
  can restore edits from a backup. A more relevant decision here is how
  [VS Code 1.102.3 handles a close](https://github.com/microsoft/vscode/blob/488a1f239235055e34e673291fb8d8c810886f81/src/vs/platform/lifecycle/electron-main/lifecycleMainService.ts#L429-L460).
  It waits for the editor’s answer and
  [reuses a pending decision, clearing quit on a veto](https://github.com/microsoft/vscode/blob/488a1f239235055e34e673291fb8d8c810886f81/src/vs/platform/lifecycle/electron-main/lifecycleMainService.ts#L519-L571).
  The [source is MIT licensed](https://github.com/microsoft/vscode/blob/488a1f239235055e34e673291fb8d8c810886f81/LICENSE.txt).
  Adopt the veto. Writing a second private draft to the desktop profile
  would change who controls its lifetime after sign-out.

These are manual and source observations. I did not run either other app.

## When the shell closes first

I typed a memo in the Web editor inside Electron 45.8.2. The original
**Workspace → Open in This Window → Compare** and **Back** silently
left the text and caret in place. Desktop nevertheless reported the
cancelled Compare destination as resumable. On Quit the outer window
closed first. The hosted view was then destroyed without asking Web
whether the writer wanted to leave.

Electron’s [close operation](https://github.com/electron/electron/blob/829b69e8cb3579771a0412e5ba35f46aabc55de8/shell/browser/api/electron_api_web_contents.cc#L1431-L1444)
defaults to skipping that check. The host has to wait for the child
view before it closes the outer window. A standalone Web window already
owns its document. In both cases only a real
[prevented unload](https://www.electronjs.org/docs/latest/api/web-contents#event-will-prevent-unload)
calls for a decision. Electron’s override permits the unload, so only
**Leave** should invoke it.

## The second request

In an isolated Linux session I tried an in-page note switch and stayed
in Web. On a separate attempt to open Compare, Return took the native
default **Stay**. The next Compare shortcut opened its own window.
The original sentence was still in Notes when I returned.

With the cursor at the end of the sentence I tried Quit. Escape kept the
editor focused and I could append a reminder about the wind. Tab and
Return on the next workspace request chose **Leave** and opened the
destination. After a successful save the same switch needed no decision.

With two unfinished notes open, Quit asked about the focused second
window first. **Stay** kept both drafts. I then closed that window with
**Leave** and opened a clean comparison. Cancelling Quit on the main
window kept the comparison open too. The next explicit **Leave** closed
the editor and the clean comparison without asking twice.

The visit used an actual Web Notes editor with a synthetic account, a
local destination and a minimal outer shell. It covers normal Desktop
navigation and quit on Linux. It does not establish packaged startup,
other platforms, remote save durability or recovery from forced shutdown.

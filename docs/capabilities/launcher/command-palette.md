# Command palette

Open **Command palette** from the top bar or press **Ctrl+Shift+P** (**⌘+Shift+P** on macOS).
The shortcut leaves text editing, input composition and other open dialogs and menus alone.
Choose **Library**, **Games shelf** or **Launcher** to move between them. **Ctrl+F** focuses the
current Library search or the [Launcher sidebar](library.md#navigation).

## Find an installation or destination

Type a visible workspace name to switch to it. Search by application name, tool path, game type,
version or loader across the entire device library. Equally strong application matches in the current
[workspace](workspaces.md) come first. Select a tool to review the exact shortcut and choose **Open**
separately. You can add a tool from elsewhere to the current workspace without copying it. For duplicate game names
it shows the last eight characters of each local ID. Include that suffix to narrow the search.
Collections show their game counts. Library destinations follow the current mode and navigation.

Use **↑** and **↓** to move, **Home** or **End** to jump and **Enter** or a click to open the
selected result. Opening a game takes you to its page. **Escape** closes the palette and returns
focus to the previous control. Closing clears the search.

Search matches all words across the title and details, ignoring case and normalizing Unicode width.
An exact title or command ID ranks ahead of partial matches. The initial suggestions include each
available category. At most 40 results appear at once. Add words to narrow a longer list.

## Review an extension command

Choose **Commands only** or begin with `>`. Search by title or qualified ID, such as
`> nova.greeter/welcome`. Library commands are available from any desktop page. A game page also
offers commands that the host resolves for that installation. Check **Extensions** for disabled or
blocked providers. If a command list fails to load, retry it while local navigation remains available.

1. Select a command to review its ID, provider and target.
2. Optionally enter up to 4,096 characters. The input starts empty. Leave out credentials and tokens.
3. Choose **Run command**. The result appears as plain text. A failed run shows its error and lets
   you try again. **Back to results** or **Escape** restores the search and discards the input and result.

The palette reads the local registry and library offline. It keeps no search or command history.
Search text stays in the renderer. Only **Run command** sends the ID, explicit input and, for a
game command, the selected instance ID to the host. The host checks availability again and supplies
the [documented command data](extension-sdk.md#script-contract) to the script. The palette adds no
permissions, file access or shell execution.

A provider refresh ends the affected review. Changing or removing the selected game also clears
a pending review of its command. Leaving a running command discards its eventual display result.
It does not cancel the host operation.

## Verification

Run `bun test ./apps/library/src/renderer/command-palette.test.tsx` for offline keyboard navigation,
focus, result limits, scope selection, command confirmation, provider changes and late responses.
For desktop verification, exercise the top-bar button and shortcut with a large library, then repeat
from a game page with an active command provider and after disabling that provider.

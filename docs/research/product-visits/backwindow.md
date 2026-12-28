# Where does the next word go after Cancel?

[Current contract](../../../apps/desktop/README.md#open-a-shared-link)

Leave a sentence unfinished in Notes. In another window type `West pier log`
in Compare. Press Ctrl+L, change your mind, press Escape and type ` wind`.
Both pages stayed open in the original Desktop. The extra word appeared at
the start of the note.

## Who still owns the keyboard?

[VS Code Quick Open](https://code.visualstudio.com/docs/editing/editingevolved#_quick-file-navigation)
lets a writer look for a file from the keyboard. In the MIT-licensed
[1.100.0 source](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/src/vs/platform/quickinput/browser/quickInputController.ts#L250-L265),
the picker remembers the element that gave it focus. On dismissal it
[checks whether focus has moved elsewhere](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/src/vs/platform/quickinput/browser/quickInputController.ts#L728-L755)
before trying to restore a visible element. A reader who has clicked into
a different editor has already made a choice.

Desktop has a separate shell and several Website windows. Two comparisons
can have the same address and different unsaved filters. The native
[menu command](https://www.electronjs.org/docs/latest/api/menu-item#menuitemclick)
knows which window received the shortcut. Keep that live window for one
opening. Give up the return if the reader switches away, the session changes
or that page navigates, even if it reloads at the same address.

## Try the next keystroke

In Linux Electron 45.8.2, the Traditional Chinese link form opened in the
main window. Escape returned to English Compare and the field became
`West pier log wind`. After an invalid address, clicking **Cancel** also
resumed the field. **Back** dismissed the form without moving either page
through history. Opening a valid Subject used the main window.

Close Compare while the form is open and leave Cite running. Escape should
stay in the main window. Cite has no claim on this action. Start a new
request from Cite and it has its own return. With a downloaded chapter
behind the form, cancellation from Compare also preserved the chapter's
position.

These observations used the Desktop shell, native keyboard and pointer
input under Xwayland, local example pages and a simulated session change.
They cover focus and history. They do not establish behavior on
[native Wayland](https://www.electronjs.org/docs/latest/api/browser-window#platform-notices),
Windows or macOS. The VS Code comparison comes from its manual and source.

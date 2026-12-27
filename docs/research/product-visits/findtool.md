# Find the right tool before looking for my work

[Current contract](../../../apps/web/src/products/README.md#find-a-tool)

A reader wants to review study cards. They have a bookmark and no file.
Another reader wants to restore a deck from a file. A directory that lists
only the deck importer sends both people to the second task. Asking them to
search all public content for “study cards” misses both jobs.

## What to borrow

In the public [Google Docs tool finder guide](https://support.google.com/docs/answer/13466905?hl=en),
the toolbar and Help menu lead to the same way to locate actions. The guide
separates finding commands from finding words in a document. It also describes
recommendations from recent use. Borrow the visible entry in the toolbar.
A first-time visitor should see useful choices without a trail of activity.

[VS Code's command palette](https://code.visualstudio.com/docs/editing/getting-started/editor-tutorial)
gives a keyboard user a way to find a command by typing part of its name.
In version 1.103.0 the
[command matcher](https://github.com/microsoft/vscode/blob/1.103.0/src/vs/platform/quickinput/browser/commandsQuickAccess.ts#L86-L127)
checks an alias as well as the label. It adds command identifiers when
two matching labels collide. The inspected code is
[MIT licensed](https://github.com/microsoft/vscode/blob/1.103.0/LICENSE.txt).
Keep the local and English names searchable. For two similar results, show
the work a person will do after following each one. An internal identifier
would mean little to a reader with two copies of the same book.

Those observations come from published help, its visible navigation and the
specified source. They do not establish authenticated suggestions, usage
frequency or how those products rank this particular task.

## Test the distinction

In [Products](../../../apps/web/src/products/directory.tsx), search this page
for **Study cards**. A person starting a card goes to **Account bookmarks**.
A person with a deck follows **Study cards** under **Open an export**.
The two links open the same permitted section. Only the latter points on
to **Transfer cards**. Back returns to the chosen row. A shared link cannot
carry a particular bookmark or a pending import.

Now search for **research table**. Someone with no data can open a table
under Writing. With a table file, choose the JSON route. With a Notion CSV,
choose the [column mapping](tablemove.md) route. These instructions change
when the user has a file, even though the page address is identical.
A visitor wanting an article *about* research tables can switch to the
wider search. A local miss must never silently send the phrase there.

The distinction changes when the tool itself accepts a stable address.
For **Journal**, a direct visit can open today in the current local time
zone. For **Templates**, it can offer a blank set of questions or a choice
of sources. Link directly in both cases. Keep the selected memo and
answers out of the address. If the destination later admits a distinct
start for creating a card, revisit the extra step through bookmarks.

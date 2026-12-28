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

## I remember the command in another language

A reader follows an English guide to **Saved boards**. In Traditional
Chinese the product is **排行** and its destination says **已儲存的榜單**.
The original product card mentioned a board as **看板**. Typing **榜單**
returned only a file importer. The person already had a saved ranking in
the browser. The other person who wanted a **看板** needed a research
table and got the ranking tool instead.

The [VS Code workbench](https://github.com/microsoft/vscode/blob/1.103.0/src/vs/workbench/contrib/quickaccess/browser/commandsQuickAccess.ts#L211-L228)
keeps the original command label when a title has a translation. Its
[quick picker](https://github.com/microsoft/vscode/blob/1.103.0/src/vs/platform/quickinput/browser/commandsQuickAccess.ts#L237-L242)
can show a distinct alias alongside a matching command. In Products the
useful second label is the one the person will see when the tool opens.

Try **Saved boards** with the site set to Traditional Chinese. The Rank
result names the local action. **榜單** keeps both the product and the file
option. **看板** points to the research table in Notes. **New saved boards**
must not combine words from two separate actions into one imaginary command.
A matching action identifies a product. It cannot tell us that this visitor
has a board, or give permission to open any particular board.

## I know what I need to do

A [collector moving over two thousand records](https://note.com/pesca_shiz/n/n43604e9b05c0)
paid for one-to-one help and spent a weekend rebuilding relationships.
**蔵書管理** should find **Copies** in Japanese. Open **Check ISBN** to
check a specific printing. The task cannot reproduce the original series
relations or import a Readee export. A [lending organizer](https://note.com/akemi_kayo/n/n51e425274a05)
uses **貸出管理** for a different job. The same directory should open
personal **Loans** and leave a shared circulation desk to its owner.

A [learner](https://note.com/chidoritohato3/n/n7c8a572b2a8d) uses **暗記カード**
for the questions they made in Anki. Try that phrase or **復習ログ**. The
existing bookmark entry names the local study controls. In English,
**Review log** should find that entry even though the letters of “log”
also appear inside “Dialogue”. No private history is searched.

Try **fanfiction tracker** before choosing a group. A reader can open
[Fic](../../products/personal/fic.md) alone. Keep **fanfiction with friends**
as another way to reach it. With an actual diary file, use
**rezics-fic.json** for the transfer instead.

## One JSON file can start two jobs

A teacher searches for **memo JSON**. Before there was a way to bring
template answers into a table, a search for those two words missed the
private memo importer. Simply indexing the new command led only to the
table. Both searches lost the original use of the file.

Now choose **New memo** to bring writing back into Notes, or **Templates**
to review the answers as table rows. Starting a table does not require
saving any private memo. [Opening a table backup](tableout.md) is a third
action with its own format. Try a [file with two observations at the same
time](memosheet.md) before assuming a date identifies a row.

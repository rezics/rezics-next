# Put the lantern after the second Return

[Current contract](../../products/applications/local-editor.md#move-a-section)

**Keep a single Markdown manuscript in Local Editor when the job is to
move one intact scene beside another in the same part.** Choose the other
heading, read the proposed neighbours, then change the draft once. A
writer deciding which part should own the scene needs a different tool.

## The gap that a filtered list hides

In *The archipelago*, an underlined H2 called *A lantern* starts at line 7.
Its twelve lines include an H3, a letter, a fenced Markdown example and a
quotation. A writer wants the letter to arrive just after the bridge is
lost. Searching Outline for “lantern” finds the moving section. Searching
for “Return” instead produces three plausible destinations.

| Original line | What the writer recognizes | What should happen |
| --- | --- | --- |
| 34 | A boat leaving at dawn | Keep this earlier scene where it is. |
| 142 | A bridge gone at dusk | Place the lantern between this scene and Green Island. |
| 161 | A Return under *The mainland* | Exclude this chapter from the choice, even though it is also H2. |

The filtered results alone cannot tell the writer that Green Island comes
next. Even the line number is temporary. Moving the lantern out of its old
place brings the bridge scene up to line 130. The preview uses the **original**
lines of all three sections, then Source follows the letter to its new place.

## What counts as a destination?

These comparisons use public manuals and a pinned implementation. They
describe the documented actions and source, without claiming hands-on use
of installed competitors.

**Scrivener 3 for Mac.** In the [Outliner, §8.3.6](https://www.literatureandlatte.com/downloads/scrivener-mac-user_manual-altcolour.pdf#page=190),
a column sort changes the working view. Dropping selected rows back into
their folder can turn that order into the book's order. For
[longer moves, §6.3.4](https://www.literatureandlatte.com/downloads/scrivener-mac-user_manual-altcolour.pdf#search=Long%20distance%20travel),
a writer can choose a Binder item from Move To. That choice makes the
item a parent and appends the selection to its children. Applied literally
to our example, choosing Return could make the lantern part of the bridge
scene. Local Editor uses an explicit side of the chosen chapter. A filtered
view can identify a chapter but cannot supply the new sequence.

**[Typora](https://support.typora.io/Outline/).** The outline can filter
headings and bring the current one back into view. A flat list and a
collapsible hierarchy can present the same manuscript differently. Keep
the first search and its focus when cancelling a move. A second, independent
search can look for “bridge” in opening words while the original Outline
still says “lantern”.

**[Obsidian](https://help.obsidian.md/plugins/outline).** Click a heading
to visit the section or drag it to rearrange the active note. The distinction
is useful. In a short window, however, a drag over 42 other scenes would
require scrolling with the pointer held down. Here the ordinary heading
still navigates. The double arrow and Alt shortcuts open a reversible preview.

**[MarkText 0.17.1](https://github.com/marktext/marktext/releases/tag/v0.17.1)**
([MIT](https://github.com/marktext/marktext/blob/c8aa33ddcd41184ecac3bd5e67451569b32d8e38/LICENSE)).
The [sidebar tree](https://github.com/marktext/marktext/blob/c8aa33ddcd41184ecac3bd5e67451569b32d8e38/src/renderer/components/sideBar/toc.vue#L7-L15)
separates a row click from expanding a branch. Its
[click handler](https://github.com/marktext/marktext/blob/c8aa33ddcd41184ecac3bd5e67451569b32d8e38/src/renderer/components/sideBar/toc.vue#L39-L48)
sends the selected slug to a scroll action. That identifies a navigation
target. For an edit we also need the source revision, the boundary after
the last child and the intended side. A displayed title by itself cannot
identify either Return.

## One change the writer can reverse

The [chooser](../../../apps/local-editor/src/move-destinations.tsx) sends
one snapshot to a worker. It keeps only siblings of the selected rank.
A changed query searches that full set. The window receives at most 40
summaries per page. Results 41–48 include the bridge at position 43.
The [planner](../../../apps/local-editor/src/scene-move.ts) independently
checks the chosen line, parent and rank against the draft. It exchanges
the selected subtree with the entire intervening run, preserving the
order of that run. This takes a second parse of the proposed file to
verify the heading positions, names, levels and descendant counts. An
open fence at the destination can make the next heading disappear.
Choosing the other side can leave every heading intact.

In the mounted Local Editor with synthetic files, the 560 × 400 baseline
hid the lower neighbour below the visible review. Moving search into its
own step and placing the selection label beside the title made both
neighbours visible. At 1120 × 780 a keyboard visit carried the words
“signed letter” across 42 siblings. Undo restored the original order in
one step. Redo, Save and Open kept the expected 2,347 bytes, including the
BOM and mixed line endings. After a second move a competing file edit
triggered Compare. Saving a copy retained both readings. These were
Chromium visits through a simulated desktop file port with real temporary
files. They do not establish native picker or filesystem guarantees.

**When the recommendation changes.** Suppose the letter itself belongs
under the Return on the mainland. The letter is an H3 under the lantern.
Moving it into another chapter would reduce one parent's child count and
increase another's. A writer managing scenes as separate project files
could use Scrivener's explicit parent choice. In one Markdown file, use
Source and review the changed hierarchy. Relaxing the sibling check to
accept any H3 would silently change the scope of the letter.

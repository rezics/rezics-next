# Which crossing should come first?

[Current contract](../../products/applications/local-editor.md#move-a-section)

**Use Local Editor to exchange adjacent scenes in one Markdown file when
the surrounding text matters.** Keep an outliner with multi-section moves
for restructuring a book in one pass. Being able to jump to the right
heading settles only the first part of the decision.

## The second crossing

A writer wants the dusk scene to foreshadow the noon departure. Both are
called *The crossing*. Each has a child called *The letter*. The third
crossing belongs to a different volume. Searching for “crossing” hides
the names of both volumes, the letters and the intervening scenes.

| Original lines | What belongs together | What moving dusk up should do |
| --- | --- | --- |
| 4–6 | The quay and the signal | Leave this scene immediately before dusk. |
| 7–12 | A noon departure and an unsigned letter | Place both after dusk. |
| 13–24 | An underlined heading, the bell at dusk, a signed letter, a fenced example and a quotation | Move all twelve lines to line 7. |
| 25–27 | Soundings | Keep this scene after noon. Moving dusk down would instead put it after Soundings. |
| 28–30 | Southbound and another crossing | Leave the volume boundary intact even though the crossing matches the search. |

An outline sorted by matches suggests three interchangeable scenes. It
would send dusk into the next volume on a downward move. A line command
could move only the words above the underline. The unit here is a complete
section of the current draft. The direction refers to manuscript order.

## What the editors show

These observations come from public product guides and the linked source
revisions. They describe the documented workflows and code paths. I did
not run installed copies of the competing applications.

**[Typora’s outline](https://support.typora.io/Outline/)** derives its
hierarchy from heading levels. A click navigates. The panel indicates the
current heading as the writer scrolls or edits, and offers a way to find
it again after manipulating the outline. Flat and collapsible displays
change what a reader can see. The lesson for the narrow REZICS window is
to keep the ordinary jump and give movement its own target. Collapsing
children or filtering them out must leave them attached.

**[Obsidian’s core Outline](https://help.obsidian.md/plugins/outline)**
gives two meanings to the same row in the active note. Click to visit,
drag to rearrange. This is the closest direct pointer operation. With a
filtered list and a hidden editor on a small screen, a drop between the
second and third matches would be ambiguous. A preview of the neighbours
in the full draft gives the writer a place to correct the direction before
anything changes.

**[VS Code’s Markdown tools](https://code.visualstudio.com/docs/languages/markdown)**
expose the active file’s heading tree, a searchable symbol jump with Enter
and Escape, and smart selection that can expand to a whole section. The
writer could inspect the selection before cutting it, locate the insertion
point and paste. This offers flexibility when changing parents. For the
two crossings, a single exchange keeps the clipboard free and avoids
having to find the other heading after the first has disappeared.

## Two implementations of a sibling move

[Heading Outliner 1.1.1](https://github.com/mysembly/heading-outliner/tree/17989d5545c075b0dc031d80481c0064e8d2c024)
([MIT](https://github.com/mysembly/heading-outliner/blob/17989d5545c075b0dc031d80481c0064e8d2c024/LICENSE))
assigns Ctrl+Shift+Up and Down to section movement on a heading line.
Its [range scan](https://github.com/mysembly/heading-outliner/blob/17989d5545c075b0dc031d80481c0064e8d2c024/main.ts#L28-L45)
recognizes leading hashes followed by whitespace and stops at a heading
of equal or higher rank. The
[exchange](https://github.com/mysembly/heading-outliner/blob/17989d5545c075b0dc031d80481c0064e8d2c024/main.ts#L382-L439)
joins arrays of lines, computes the new cursor from the old line offset
and column and dispatches a CodeMirror change. The offset is useful here.
The line recognizer alone would miss the underlined crossing and treat
the hash example inside its fence as a boundary. Joining strings with LF
alone also cannot establish which breaks belonged to a mixed-ending file.

[Editor Outliner at 7e33ef5](https://github.com/archit90/obsidian-editor-outliner/tree/7e33ef5f95ec6e6c7ec0f2f42ec0e28788ff74a6)
([MIT](https://github.com/archit90/obsidian-editor-outliner/blob/7e33ef5f95ec6e6c7ec0f2f42ec0e28788ff74a6/LICENSE))
tracks [fenced regions before classifying headings](https://github.com/archit90/obsidian-editor-outliner/blob/7e33ef5f95ec6e6c7ec0f2f42ec0e28788ff74a6/src/parse.ts#L217-L249).
Its [heading operation](https://github.com/archit90/obsidian-editor-outliner/blob/7e33ef5f95ec6e6c7ec0f2f42ec0e28788ff74a6/src/ops.ts#L300-L314)
finds a run among the parent’s children, chooses the sibling before or
after it and stops at an edge. It also supports list and body operations.
Local Editor already parses CommonMark for chapter proofs. Reusing that
boundary gives the proof and the move the same answer for a quoted heading.
Only adjacent peers of the same rank can swap without a decision about
changing the hierarchy.

## What the writer can verify

The [outline](../../../apps/local-editor/src/manuscript-outline.tsx)
takes a line from the current draft. The
[proposal](../../../apps/local-editor/src/scene-move.ts) reads the entire
file in a worker and parses the proposed order again. A second parse costs
another pass and another heading index, but catches a new neighbour absorbed
by a setext heading or an open fence. Each direction pays that cost. The
window receives the replacement range and at most three section summaries.
Applying it checks the serialized draft and costs another whole-file read.
The same 16 MiB limit bounds the file. No folder search or additional file
permission is involved.

In a local Chromium visit to the Vite renderer, the outline’s 41st *Passage*
moved above the 40th from the next page. Back returned to the selected words
in the displaced scene. In the compact window, the selected words in the
signed letter followed their parent through a move, Undo and Redo. The
crossing fixture retained its BOM, all three kinds of line break and its
428 UTF-8 bytes after Save and Open. A fixture at the Tauri command boundary
read and wrote a temporary file and reported a competing edit on Save.
Compare showed the two readings. This exercises the renderer and its
file contract. Native picker and filesystem guarantees need a native visit.

**What changes the recommendation?** Suppose the writer wants to move
the signed letter alone into the noon scene. Both letters are H3, but
each is an only child. Exchanging those two headings could change who
wrote the letter. Local Editor declines. Use an explicit Source selection
or a tool with a destination and a parent change. For moving eight adjacent
scenes together, Editor Outliner’s run is a closer fit. Eight separate
reviews can expose seven intermediate orders the writer never wanted.

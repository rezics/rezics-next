# Which bell should ring twice?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

A ferry log says “Ring the bell.” under Dawn, Noon and Dusk. Only the last
sailing now needs a second signal. Even after finding [the right field
note](memofind.md), an excerpt that just says “Ring the bell.” leaves the
writer guessing. Opening the first match and typing the correction changes
the wrong sailing.

## From a note to a line

[Apple Notes on Mac](https://support.apple.com/guide/notes/not18ab658ed/mac)
describes two scopes. Library results include a folder and can rank a title
or recent update highly. Command-F searches within a specific note. That
split helps when the writer already knows the log and wants to look for a
different phrase inside it. Here the writer still needs the same phrase
and may want to compare a second log before opening either one.

In [Simplenote Electron 2.27.3, GPL-2.0](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/package.json#L9-L11),
the [results bar](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/lib/search-results-bar/index.tsx#L26-L62)
shows the current position once a hit is selected. The arrows wrap in both
directions and are disabled for a lone result. The
[editor](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/lib/note-content-editor.tsx#L1495-L1516)
selects the corresponding range, centers its line and decorates that hit.
These observations come from the public guide and release source. I did
not run either vendor client.

## Choosing the dusk instruction in Notes

Search for “ring the bell” and expand **Show match** under a result.
Read the preceding line when the match starts a line. Move forward to
Noon, back to Dawn or ahead to Dusk. Each memo has its own position.
On a phone the arrows sit beside the count so comparing the lines leaves
the list in place. With a keyboard, Tab to the next match button and
press Enter twice. Tab to the excerpt and press Enter to select those
words in the editor. Move past the selection, add “ twice” and save.
Back to list on a phone returns to the filtered results. An edit can
change which lines still match, so inspect the saved text again.

The counter covers selectable, non-overlapping occurrences in that memo.
A single match needs no arrows. A count like **12 / 12+** means a further
match exists and the total is still unknown. Previous at the beginning
and Next at the end stop. Wrapping from the first hit to the last, handy
in Simplenote when correcting a closing line, would require a complete
count or a reverse scan. For a frequent term in a long log that tradeoff
favors Simplenote.

Notes reads one current body on request, keeping up to twelve short
passages and the positions needed to revisit earlier batches. Crossing
a batch boundary reads that saved version again. A failed read can be
retried at that boundary. A different revision invalidates the positions.
Opening a passage checks the current editor text and revision again.
If someone has corrected the log in the meantime, read the latest wording
before editing. Never move a correction to the first similar line.

A search for “Dusk Ring” can join the heading and instruction across a
paragraph break. When only the normalized text matches, the excerpt shows
why the memo appeared. It has no selection action. Open the memo from its
ordinary row to read it or shorten the search to the words on one line.

# Find and deliver open music

The [reader and contributor journey](../../products/guides/music-and-screen.md#find-music-for-a-new-scene)
uses the [shared choice client](../../../packages/client/src/subject-choice.ts). A recording or an
audio asset version can supply the selected [About evidence](../search/conditions.md#search-introductions).
Use the [scene vocabulary](../../../packages/operations/subject-choice.md) for human and agent classification.
A preferred term expands recall. Only the current reader can request a model ordering.

A scene request reads one native window of at most 12 Subjects and resolves that window in one
[hosted music operation](../../../services/kernel/src/content/music/operations.md).
A recording resolves to its current published rendition. A version resolves only to that version.
Enforce loop, tempo and license again on that one result. Collapse duplicate submission IDs
within the page. Preserve the native continuation even if every candidate was withheld.

With no scene criteria the player uses one published queue window of up to 20 entries.
A catalogue reader with listening access resolves one group of up to 20 visible track positions.
If resolving even one recording or audio version fails temporarily, retry the same selection
in place. An absent rendition or loss of access hides the controls. Open **Playlist** on the player to choose a position in the current queue. Repeated recordings retain
their own places. The [sample playlist](https://storybook.rezics.dev/?path=/story/pages-subjects-music-showcase--playlist)
includes a reprise. A listener explicitly advances to later groups.
Only the chosen file and subsequent playback positions fetch bytes. Stop transfers and release
audio when the document leaves or the reader session changes. Review playback ends with the queue.
For decoded audio up to 160 MiB, the Web Audio source uses the file rate and the exclusive
end frame. Larger tracks and devices without a compatible AudioContext use browser media
playback. Its repeat boundary is approximate. The original frame values remain in the export.
The [command examples](../../../examples/assets/README.md#find-music-for-a-scene) use the same
digest, immutable asset version, license, credit and continuation contracts.

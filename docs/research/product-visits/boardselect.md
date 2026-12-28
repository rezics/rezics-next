# The last two places on a reading board

[Current contract](../../../apps/web/src/threads/subject-boards/README.md#choosing-entries-for-a-board)

A reading group revisits Sea glass after each of two other books. My Rank
board has 198 entries. I want The tower from page 1 and the return to Sea
glass on page 2. I may recognize that second choice first. Reading only two
candidates saves work at exactly the wrong point. It makes every later
choice impossible.

## What counts as one entry?

[YouTube's playlist guide](https://support.google.com/youtube/answer/57792?hl=en)
distinguishes changing the order of a playlist from temporarily changing
the order while watching. That distinction matters for a reader trying a
different sequence on their own board. The source should remain untouched.

The [playlist item reference](https://developers.google.com/youtube/v3/docs/playlistItems)
gives an item its own ID, a position and a separate reference to the video.
The [list operation](https://developers.google.com/youtube/v3/docs/playlistItems/list)
can follow page tokens for a playlist, with up to 50 results per request.
Reading a known set of item IDs follows different rules. These are observations
from the help and API documentation. A short list of things I can name is
useful for confirmation. It cannot replace browsing when I need to find
a particular appearance first.

[Jellyfin 10.10.7](https://github.com/jellyfin/jellyfin/releases/tag/v10.10.7)
provides a useful counterexample. In that
[GPL v2 source tree](https://github.com/jellyfin/jellyfin/blob/aefb9b2cffca3ccb7a95d89af0d9fb2040de6ed3/LICENSE),
the [playlist manager](https://github.com/jellyfin/jellyfin/blob/aefb9b2cffca3ccb7a95d89af0d9fb2040de6ed3/Emby.Server.Implementations/Playlists/PlaylistManager.cs#L215-L233)
excludes existing item IDs and removes duplicates from a proposed addition.
The [reader](https://github.com/jellyfin/jellyfin/blob/aefb9b2cffca3ccb7a95d89af0d9fb2040de6ed3/Jellyfin.Api/Controllers/PlaylistsController.cs#L518-L541)
filters by viewer visibility before applying the requested offset and limit.
For an inventory where a second submission would be a mistake, I would
choose that addition rule. For an ordered rereading it erases a decision.

## Bringing the sequence into Rank

The [shared picker](../../../packages/ui/src/components/entity-picker.tsx)
selects distinct Subjects. Removing a selected ID there removes every match.
Give it Sea glass, The tower and Sea glass and ask it to drop the last one.
The first goes too. Keep that control for search. Let Rank distinguish each
imported row by its source page and place on that page. A missing preview
leaves a gap. A later visible entry keeps its number.

[Find Subjects](../../products/community/boards.md#choose-entries-from-a-collection)
uses the reader's existing access. It follows one cursor at a time. Checking
page 2, item 3 before page 1, item 2 still puts The tower first on the board.
Reviewing the selection shows both page numbers. Uncheck either row to make
space. Add gives each appearance a fresh board key and Undo removes the batch.
The source title, member keys, curator notes and reading progress stay behind.

This choice costs another read of each selected Collection page when adding.
A revision alone can miss changes in a dynamic list. Rank compares the
disclosed row sequence and checks the selected previews again. On a changed
or unavailable read, return to the source and preview it again. The board
stays intact. This is a check of the selected windows, with no promise of
an atomic snapshot across requests. A service with stable item IDs and
direct reads can verify a sparse selection more cheaply. Rank cannot jump to
an unseen page or infer what an undisclosed entry contains.

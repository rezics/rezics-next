# World atlases

A book club publishes a city map in one Post and a station plan in another. A Realm manager links the
drawings. A reader follows Mira's train to Old Town, enters the station, checks the transfer and writes a
private note. Another discussion can open that same platform at midnight. In a second playthrough the
reader takes the ferry instead.

## Make and use one

1. Publish an [interactive map](../../../apps/web/src/threads/subject-boards/maps.md) in a Blocks Post.
   Choose **Start an atlas with this map**. The creator center also offers a new atlas. Add another sheet
   by pasting an exact Post revision link and choosing a map occurrence.
2. In [Studio](../../../apps/web/src/atlas/studio.md), give the station a parent and a floor. Link one or more
   city markers to it. Mark two appearances of the transfer with the same location ID. Set the calendar,
   branches, marker availability and events. Preview, save a draft and publish the version you intend.
3. Open [Worlds](../../../apps/web/src/atlas/gallery.md) at `/{locale}/atlases` to browse releases, preview a
   drawing, filter by Subject or resume editing under **My atlases**. Personal releases can be public. Realm releases are available within the Realm.
   A Subject filter is a discovery aid. A Zone, Subject or link grants no access.
4. Choose **Atlas** in a Blocks editor or type `/atlas`. [Pin a release](../../../apps/web/src/atlas/embed.md)
   by default or choose to follow future releases. Each occurrence owns its opening view and readable
   annotation. They do not change the source atlas. Copy a specific location from the reader to
   [open it from an installed game](../launcher/atlas.md).
5. In the [reader](../../../apps/web/src/atlas/reader.md), follow links, return along the actual path, change
   dates or search the timeline. Use the private playthrough controls below the drawing or return through
   **Exploration** from Worlds or Library at `/{locale}/library/exploration`.

## What is shared

| Owner | Stored information | Effect of a change |
| --- | --- | --- |
| Post and Media | Exact Post, revision, occurrence, geometry, image and credits | An edit creates a different revision. A denied read withholds the drawing and its contents. |
| [Atlas](../../../services/kernel/src/atlas/README.md) | Publication, immutable definition, navigation, calendar, authored text and references | An editor can distribute one selected revision. Withdrawal hides the release history. |
| Embedding work | Atlas ID, release selection, initial view and public note | A pin stays on that released revision. An unpinned reference uses the current release, including in an old Post. |
| [Reader](../../../apps/web/src/atlas/progress.md) | Playthrough labels, visited targets, private notes and local selection | Another reader or another run starts independently. |
| [Application Data](../../../services/kernel/src/application-data/README.md) | Optional account journal, generation and revision | A full clear advances the generation. Old clients must review before writing again. |
| Launcher | One pinned website link per local game installation | Replacing or forgetting it leaves exploration, Library and save files alone. |

A personal atlas stays personal when copied. A Realm copy stays under current Realm management.
Copying gives the atlas an independent history. Reusing, pinning and forking all preserve the need to
read the original Post. A released atlas discloses its own text and locators to its audience even if a
drawing is unavailable. Review titles, keys, notes and timeline entries before publishing. Use neutral
labels for hidden content. Each viewer's authorized Post read supplies the drawing, and the selected
revision must declare the attachment. No nested reference can replace that original read.

### Location and time

The [format](../../../packages/document/src/atlas.ts) admits up to 64 ordered sheets in eight levels,
200 marker bindings per sheet, 12 branches and 256 events in a 256 KiB definition. The first sheet
is a root. Parents are acyclic. Portals may return to another sheet and multiple entrances may reach
the same floor. A stable location ID intentionally joins markers across sheets. Otherwise the pair of
sheet key and marker key identifies a target. A standalone map has a separate identity for its exact
Post revision and occurrence. Keep an ID for the same objective and create a new one when its meaning
changes. A copied atlas starts with a new ID and no playthroughs.

Each atlas names an integer calendar with inclusive bounds. Authors can count years in a named era,
use days relative to a turning point or leave the event date unknown. An undated event follows dated
events and opens at the reader's current date. A branchless entry applies across branches.
[Hosted chapters](../../../apps/web/src/books/reader/atlas.tsx) can disclose the position of the currently
open chapter in its selected outline. [Narrata](../../../apps/web/src/narrata/atlas-choices.tsx) supplies
option keys from the confirmed route. These hints can guide reveals. Explicit spoiler flags still need
a reader decision. The rules control presentation only. Sharing a link never copies manual reveals,
the reader's chosen playthrough or a private note. Exploration cannot advance either story.

### Personal data

Guests keep a tab journal. Signed-in readers use a browser copy scoped to their Account. Signing out
leaves that copy on the device. Clear it before leaving a shared device. Sync begins only by reader
choice and requires a direct website session, the appropriate Application Data scopes and the direct
Global `gate:application_data` grant. The desktop shortcut opens the user's browser. It conveys no
authority to read this journal. No automated game or save detection supplies these fields.

The journal is one closed record of up to 192 KiB and 128 playthroughs. Three-way reconciliation can
combine independent edits. Conflicting changes and an unexpected reset pause automatic writes for
review. A full cloud reset moves the journal to Trash. It leaves other devices' local copies
intact. Restore requires an empty cloud journal and starts a fresh generation. See
[storage and recovery](../../../apps/web/src/atlas/progress.md) for the precise controls.

## Acceptance

The Content owner coordinates the complete journey. Source is integrated on the development line.
The following cases still require release qualification.

- **Publication and access.** Publish a protected Realm atlas with a drawing from a second protected
  source. Try a member with both grants, one without the Post, a former manager and an anonymous
  reader. Revise, publish, withdraw, restore and republish. Compare historical links and follow-latest
  blocks. Revoke each source independently and reopen the target. Inspect credits and attachment reads.
- **Authoring and reading.** Repeat the [Lantern Bay journey](../../../apps/web/src/stories/community/authoring/world-atlas.stories.tsx)
  on phone and desktop. Exercise multiple entrances, return, boundaries, hidden targets, keyboard
  selection, a moved chapter, a confirmed and a rejected story choice and a missing source.
- **Personal exploration.** Follow one goal from two Posts and a chapter. Change runs and accounts.
  On two signed-in browsers exercise denied sync, offline edits, competing note changes, lost
  acknowledgement, a full reset, a stale reconnect and deletion of the account. Check that neither
  publication nor public links contain personal data.
- **Desktop.** Open a pinned view from a packaged game and Overlay. Replace the link while playing,
  remove it, disconnect the device and confirm that the browser independently enforces access.

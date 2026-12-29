# Saved Library views

Start with the [Library contract](../../../../docs/capabilities/library/README.md) and
[acceptance guide](../../../../docs/areas/library.capabilities.md).
The Web client presents personal facts, private resources, public Collections and published logs under
different access rules. Reading or saving does not require a purchase. The
[engineering owner](../../../../docs/architecture/modules.json) for the Kernel Library
modules is `commerce`. The Library’s product contract and release gates are independent.

The [workspace](workspace/library-nav.tsx) keeps Shelf, Collections and Activity reachable across
private views. Continue and labels remain shelf sources. A record borrows the main pane while its
source owns the current results and return focus. The [shared rail](../../../../packages/ui/README.md#library-navigation)
provides rows and disclosure controls for both Web and Launcher. Each product owns its reads,
destinations and selection.

Follow [guest Collection search](../../../../docs/capabilities/search/sources.md#search-within-one-collection)
to the [correct caller](../../../../docs/areas/search.capabilities.md#guest-collection-search)
when changing the search action inside a list.

| Task | Guide | Start in code |
| --- | --- | --- |
| Open a project component, save a game or share a team destination | [Resources](#resources) | [Signed-in page](resources/page.tsx), [native requests](resources/server.ts) |
| Navigate a shelf, restore its layout or inspect a Like | [Shelves and saves](shelf/README.md) | [Library navigation](workspace/library-nav.tsx), [entry read](shelf/entries-read.ts) |
| Inspect a shelf record or a Collection member in place | [Shelf records](shelf/README.md#inspect-a-shelf-record), [Collection shortcuts](collections/README.md#expand-a-collection-in-the-library) | [Library panes](workspace/panes.tsx), [Collection rail](workspace/collection-rail.tsx) |
| Change status, labels, visibility or an imported record | [Records and labels](records.md) | [Labels](labels-page.tsx), [selected corrections](selected-entry-correction.md) |
| Compare editions, change a reading plan or reorder Read next | [Books by work](../../../../docs/capabilities/library/reading-shelf.md) | [Reader](reading-shelf/view.tsx), [private commands](reading-shelf/server.ts) |
| Identify a copy, change it or lend it | [Copy inventory](copies.md) | [Copy windows](copies-windows.md), [loans](loans-reading.md) |
| Continue reading, correct progress or publish a log | [Reading and history](activity/README.md) | [Book checkpoints](continue/hosted-checkpoint-books.tsx), [private diary](activity/private-diary/README.md) |
| Return to a saved video cut | [Continue watching](../../../../docs/products/personal/progress.md#continue-watching-a-video) | [Player controls](video-positions.tsx), [saved cuts](continue/continue-videos.tsx), [account sync](continue/video-position-sync.ts) |
| Read or compare a Collection and filter its members | [Collection reading](collections/README.md) | [Browser](collections/directory/collection-browser.tsx), [filters](collections/reader/collection-filters.tsx) |
| Select, arrange and publish occurrences | [Collection editing](collections/editor/README.md) | [Workspace](collections/editor/collection-authoring-workspace.tsx), [bulk recovery](bulk-operation-recovery.md) |
| Check viewer replacement, retries and private archive custody | [Session and admission](admission.md) | [Library application](application.tsx) |

Follow [Following](following-reading/README.md) for feed reading and
[private export](private-export/README.md) for the complete archive. A public member
can remain visible after a reader change even when every private overlay disappears.

## Resources

Open **My Library → Resources** at `/{locale}/library/resources`. Choose a personal library or
an organization before creating a project, game or other [resource](../../../../docs/products/applications/library.md).
Choose a repository in the same library for a file or folder component and enter its path from
the repository root. A saved destination keeps its kind and repository. A different repository
needs a new destination. Old links stop at the removed destination.

On a repository or its root destination, expand **Used by** to find the resources that point to
it in this library. Each resource appears once. Follow its name to open the whole resource or
choose a specific component by name and path. **Back to repository** reopens the page and
focuses that selection. Type and text filters apply within this repository.

Before deleting a repository, use **Used by** to find destinations to remove or replace. Copying
a repository to a team leaves its referring resources in the personal library. In both reviews,
the links open separately so you can keep the review open.

Open a resource or a specific destination to copy a live link or pin its current revision.
An unavailable pin offers an explicit return to the latest version. Personal links require the
same account. Team members open their own authorized view. Paste the link into REZICS Library on
a computer to choose a local copy. A Roblox page opens on the web and keeps joining separate.
[Portable definitions and device choices](../../../../docs/architecture/library.md)

The [editor](resources/editor.tsx) sends one reviewed definition and its expected revision.
A retry with an uncertain outcome keeps that exact command. An owner who copies a personal
definition to a team reviews it under new identities and must select a team repository or
detach each component before saving. No command sends a local path or device binding.

The [resource stories](../stories/library/workspace/resources.stories.tsx) use in-memory fixtures.
Search for **Harbor** to cross an empty page, open the last result and return. In **Team component**,
compare the component and repository links. **Missing pin** and **Interrupted save** cover recovery.
In **Withdrawn membership**, edit and save a team component to see access loss clear the draft.
In **Team repository**, expand **Used by** and open **Release notes** on page two. Return and
search for **Release** to reach the same file after an empty first page.
[Request bounds](../../docs/library.md#resources)

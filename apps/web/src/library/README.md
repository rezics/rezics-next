# Saved Library views

Start with the [Library contract](../../../../docs/capabilities/library/README.md) and
[acceptance guide](../../../../docs/areas/library.capabilities.md).
The Web client presents personal facts, public Collections and published logs under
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
| Navigate a shelf, restore its layout or inspect a Like | [Shelves and saves](shelf/README.md) | [Library navigation](workspace/library-nav.tsx), [entry read](shelf/entries-read.ts) |
| Inspect a shelf record or a Collection member in place | [Shelf records](shelf/README.md#inspect-a-shelf-record), [Collection shortcuts](collections/README.md#expand-a-collection-in-the-library) | [Library panes](workspace/panes.tsx), [Collection rail](workspace/collection-rail.tsx) |
| Change status, labels, visibility or an imported record | [Records and labels](records.md) | [Labels](labels-page.tsx), [selected corrections](selected-entry-correction.md) |
| Compare editions, change a reading plan or reorder Read next | [Books by work](../../../../docs/capabilities/library/reading-shelf.md) | [Reader](reading-shelf/view.tsx), [private commands](reading-shelf/server.ts) |
| Identify a copy, change it or lend it | [Copy inventory](copies.md) | [Copy windows](copies-windows.md), [loans](loans-reading.md) |
| Continue reading, correct progress or publish a log | [Reading and history](activity/README.md) | [Book checkpoints](continue/hosted-checkpoint-books.tsx), [private diary](activity/private-diary/README.md) |
| Read or compare a Collection and filter its members | [Collection reading](collections/README.md) | [Browser](collections/directory/collection-browser.tsx), [filters](collections/reader/collection-filters.tsx) |
| Select, arrange and publish occurrences | [Collection editing](collections/editor/README.md) | [Workspace](collections/editor/collection-authoring-workspace.tsx), [bulk recovery](bulk-operation-recovery.md) |
| Check viewer replacement, retries and private archive custody | [Session and admission](admission.md) | [Library application](application.tsx) |

Follow [Following](following-reading/README.md) for feed reading and
[private export](private-export/README.md) for the complete archive. A public member
can remain visible after a reader change even when every private overlay disappears.

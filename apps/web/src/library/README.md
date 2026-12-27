# Saved Library views

Start with the [Library contract](../../../../docs/library/README.md) and
[acceptance guide](../../../../docs/areas/library.capabilities.md).
The Web client presents personal facts, public Collections and published logs under
different access rules. Reading or saving does not require a purchase. The
[engineering owner](../../../../docs/architecture/modules.json) for the Kernel Library
modules is `commerce`. The Library’s product contract and release gates are independent.

Follow [guest Collection search](../../../../docs/search/sources.md#search-within-one-collection)
to the [correct caller](../../../../docs/areas/search.capabilities.md#guest-collection-search)
when changing the search action inside a list.

| Task | Guide | Start in code |
| --- | --- | --- |
| Navigate a shelf, restore its layout or inspect a Like | [Shelves and saves](shelves.md) | [Library navigation](library-nav.tsx), [entry read](entries-read.ts) |
| Inspect a shelf record or a Collection member in place | [Shelf records](shelves.md#inspect-a-shelf-record), [Collection shortcuts](collections.md#expand-a-collection-in-the-library) | [Library panes](workspace/panes.tsx), [Collection rail](workspace/collection-rail.tsx) |
| Change status, labels, visibility or an imported record | [Records and labels](records.md) | [Labels](labels-page.tsx), [selected corrections](selected-entry-correction.md) |
| Identify a copy, change it or lend it | [Copy inventory](copies.md) | [Copy windows](copies-windows.md), [loans](loans-reading.md) |
| Continue reading, correct progress or publish a log | [Reading and history](reading.md) | [Book checkpoints](hosted-checkpoint-books.tsx), [private diary](private-diary/README.md) |
| Read or compare a Collection and filter its members | [Collection reading](collections.md) | [Browser](collection-browser.tsx), [filters](collection-filters.tsx) |
| Select, arrange and publish occurrences | [Collection editing](collection-editing.md) | [Workspace](collection-authoring-workspace.tsx), [bulk recovery](bulk-operation-recovery.md) |
| Check viewer replacement, retries and private archive custody | [Session and admission](admission.md) | [Library application](application.tsx) |

Follow [Following](following-reading/README.md) for feed reading and
[private export](private-export/README.md) for the complete archive. A public member
can remain visible after a reader change even when every private overlay disappears.

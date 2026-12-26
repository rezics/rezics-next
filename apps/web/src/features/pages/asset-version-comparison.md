# Compare published asset versions

The [asset lead](asset-overview.tsx) groups the version action with the current item. For instance,
**Versions of this illustration** reads the artwork. Follow a component link first to inspect
the model used in it. The available number of versions is unknown until the reader opens the
dialog. An empty, complete initial result identifies the item and reports no visible versions.
A partial read, a later page and a failed request retain their own states.

The [reader](asset-version-comparison-read.ts) starts with the current version when possible.
The selectors offer a page of visible sibling versions and retain the selected pair across pages.
Swap the columns, show only differences or follow a linked version to its evidence. The current
version is plain text. The two columns share a full-width property heading even on narrow screens.
Closing the comparison restores focus to its trigger.

Each side supplies its own label, format, cited licence and [technical facts](asset-technical.ts).
An absent value means the visible selection did not report it. No facts come from the parent, a sibling
or a linked file. Values compare as unordered sets. Quantities use the complete unit identity, decimal
amount and bounds. For example, `+1.2` and `+1.20` in the same unit compare equal while the original
precision remains visible. Local files can be inspected separately in the [preview tools](../asset-tools/README.md).

The [action](asset-version-comparison-actions.ts) binds to the requesting reader and performs private,
uncached reads on demand. Each request reopens the source Overview in the same Realm and verifies
the Context, Subject, revision and active release before and after the comparison. It reads one incoming
page of up to 24 `rezics:versionOfAsset` links and checks the visible forward parent of both selected
versions. Only two columns are read, including choices retained across continuation pages.
The response is limited to 256 KiB. A failed read withdraws the earlier result. Changing the source,
reader, locale or preferences retires the visit and cancels pending work.

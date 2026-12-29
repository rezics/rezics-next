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
precision remains visible. Inspect local files separately in the [preview tools](../asset-tools/README.md).
For the file pins a package actually selected, [compare the project snapshots](package-project.md).

The [action](asset-version-comparison-actions.ts) binds to the requesting reader and performs private,
uncached reads on demand. Each request reopens the source Overview in the same Realm and verifies
the Context, Subject, revision and active release before and after the comparison. It reads one incoming
page of up to 24 `rezics:versionOfAsset` links and checks the visible forward parent of both selected
versions. Only two columns are read, including choices retained across continuation pages.
The response is limited to 256 KiB. A failed read withdraws the earlier result. Changing the source,
reader, locale or preferences retires the visit and cancels pending work.

## From a Zone

The [asset detail](asset-detail.tsx) opens the Zone's own Subject record. It can use the native
Overview's vocabulary when the two reads agree on the Subject ID, type, Context, revision and
release. Only the definitions inform asset facts and source labels. Statements, related records,
gallery media and actions still come from the selected visit. An unavailable vocabulary leaves
the admitted cover, title and Library controls usable.

On wide screens the [inspector](asset-overview.tsx) pairs the preview with the selected format,
cited licence, creator, compatibility and version action. On a phone the inspector follows the
preview. Saving a version acts on that exact Subject. The [lantern example](../../stories/zones/examples/personal-assets.stories.tsx)
opens two exports with the same title and version label. Compare their formats, then save the GLB
and follow it to the personal Library.

## Distinguish versions with the same title

The [Godot submission guide](https://docs.godotengine.org/en/stable/community/asset_library/submitting_to_assetlib.html)
distinguishes an author's version string, an internal update number, an engine version and a download commit.
The [4.3 editor description](https://github.com/godotengine/godot/blob/4.3-stable/editor/plugins/asset_library_editor_plugin.cpp#L275-L286)
displays the supplied version string. Its [library query](https://github.com/godotengine/godot/blob/4.3-stable/editor/plugins/asset_library_editor_plugin.cpp#L1064-L1070)
separately uses the engine branch to find compatible entries.

In REZICS the version row belongs to the selected record. The [picker](asset-version-comparison.tsx)
has only titles and identities for other candidates. Keep the full title and distinguish ties and
unnamed choices with [short references](../../../../../packages/ui/docs/identity.md#identifiers).
Carry the chosen reference when paging leaves its namesakes behind. Avoid guessing order or compatibility
from a title, catalogue revision or ID. Reading every candidate's facts would also multiply the two-column
read budget. Revisit the labels if admitted summaries gain version facts.

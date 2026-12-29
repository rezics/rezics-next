# Creative assets from Zones to a Library project

A level designer finds a lantern in a collection of props. The artist also lists it in a personal
store. The designer wants to save it once, choose the glTF version and later use that exact file
in a project. A colleague needs to reproduce the selection after an update.

## What exists

| Step | Human or agent entry | What that establishes |
| --- | --- | --- |
| Identify a model | [Inspect versions and files](../creation/assets.md#inspect-a-version) or [query the catalogue](../../../examples/assets/README.md). | Compare formats, creators and reported specifications on the selected version. A model can come in several packs. |
| Consult an external listing | The [Fab reader](../../../packages/distribution/FAB.md) can prepare a catalogue draft from public metadata. | Purchase, account access and protected files stay with the source. |
| Save it | Open [Library](../../../apps/web/src/library/asset-library.tsx) at `/{locale}/library?assets=1` or inspect the [personal shelf](../../capabilities/library/copies.md#personal-asset-library). | A wish, a Copy and a purchase can exist independently. Removing the wish leaves any purchase in place. |
| Check delivery | Inspect the [buyer’s licence](../../capabilities/economy/asset-shop.md#find-a-buyers-licence) or [team seat](../../capabilities/library/asset-library.md#team-roles-and-seat-limits). | The test shop and private workspaces need development access. [Commerce](../scope.md#public-systems) stays outside first public scope. |
| Use a file | Inspect the [local index](../../../packages/distribution/LOCAL.md), [dependencies](../creation/distribution.md) and [project snapshot](../../../packages/distribution/PROJECT.md). | A project can pin files and terms. [Editor examples](../../../examples/assets/README.md) cover selected transfers. |

## Where the path stops

The [online Launcher shelf](../../capabilities/launcher/rezics-shelf.md#read-a-library-shelf) offers
video games and visual novels. Neither the [typed sources](../../../apps/library/src/shared/library-cloud.ts)
nor the [shelf picker](../../../apps/library/src/renderer/rezics-shelf.tsx) offers a creative asset shelf.
The file tools above do not establish a continuous path from a Zone to a [REZICS Library project](../applications/library.md).

## Proposed Assets Zone and Library template

**Open proposal.** Use Assets as a curated Zone and Library as a reusable template for a model,
sound or font collection. A Zone would choose its navigation, sources and filters. “My assets”
would show the current personal Library intersected with the Zone’s permitted selection.
[Zone source reads](../../capabilities/zones/README.md#public-exposure-boundary) require separate
admission. The first public scope covers configured static pages.

Before adopting this proposal, follow the same selection through three cases.

1. Save the lantern in one Zone, then visit the artist’s Zone. Check the same saved record even if
   the result falls beyond the first page in both sets. Removing a Zone should leave the personal record.
2. Choose between two formats for one version. A desktop handoff must preserve the version,
   format and actual file. A matching title alone cannot select the download.
3. Lose the team seat before downloading. Recheck current access. A local file and a past project
   snapshot each answer separate questions about what was used.

[Library ownership](../../areas/library.md) · [Commerce ownership](../../areas/commerce.md) ·
[Launcher ownership](../../areas/launcher.md) · [Back to the product map](../README.md)

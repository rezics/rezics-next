# Creative assets across Zones and Library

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

## Browse and keep an exact version

Open **Browse by type → Creative assets** or visit `/{locale}/assets`. The
[site setting](../../capabilities/zones/README.md#public-directory) can point to a public Zone.
Without a setting, the link opens Search across the four catalogue types. If a configured
site becomes unavailable, retry that address. A failed site never widens the search.

1. In the [Assets starter](../../../packages/definitions/presentation/asset/zone.json), choose
   a tool channel and a category such as **3D models → Props**. Use **Filters** to select GLB,
   compatible versions and licence terms. One version must satisfy all these requirements.
   Use **Asset versions** to browse exports directly. A package release can group several works.
2. Open the lantern's matching GLB version and add it to your wish list. Return from the top
   of the page to keep your search and place in the results. The artist's Zone and the props
   Zone can both lead to that Subject. The FBX version keeps its own facts.
3. Choose **My assets** in the Zone to see personal entries that belong to its current readable
   catalogue. The personal [asset library](../../capabilities/library/copies.md#personal-asset-library)
   spans Zones. Removing the lantern from a Zone leaves the personal record in place.
4. In [REZICS Library](../../capabilities/launcher/library-sources.md#my-assets), connect the same account, allow
   collection and Subject reads and open **REZICS online → Assets**. Choose the saved version or package release.
   Obtain the file from its provider under the applicable terms. Select the local file, check
   the evidence and add it to a project. Keep the source record with the project snapshot.

A [Library project](../applications/library.md) can point to the snapshot folder. Keep the files and
source evidence with the project. Binding the folder on another device requires a copy there.

A wish alone supplies no download access. A catalogue match tells you which file you selected.
Check the current licence or team seat separately. An existing local copy can outlive a seat.

## Set up a site

In **My Zones → Create Zone**, choose **Assets**, name the site and review the pages before
publishing. Edit the [sidebar and pages](../../capabilities/zones/configuration.md#give-a-catalogue-its-own-sidebar)
as for any Zone. Narrow the saved scopes to restrict the site. A filter on one list changes that
list alone. The first public scope covers static pages. [Source reads](../../capabilities/zones/README.md#public-exposure-boundary)
and private Library operations require independent admission.

[Library ownership](../../areas/library.md) · [Commerce ownership](../../areas/commerce.md) ·
[Launcher ownership](../../areas/launcher.md) · [Back to the product map](../README.md)

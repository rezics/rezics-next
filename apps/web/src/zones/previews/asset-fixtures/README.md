# Creative asset discovery sample

Open **Zones → Discovery → Assets** in Web Storybook. The home, tool channels, creator pages,
sets and exact-version bookmarks use one development-only catalogue. The configured Zone has its own
[small set of native reads](../../../kernel/fixtures/asset-examples.ts). Shared examples keep the same
Subject IDs. Neither sample delivers a file or grants permission.

## Reproduce the population

[`assetDiscovery(locale)`](../assets-data.ts) is the generator. Loading the story recreates the
sample in memory. Records need no clock or browser randomness. Images load online.
The English and Chinese catalogues use identical IDs, publication dates, edition order and pictures.
Preview copy uses Simplified Chinese for Chinese locales and English elsewhere.

[Seed 191](versions.ts) selects editions, tools and studios from stable slugs.
The calendar ends on 30 September 2026. Each family in [catalogue.ts](catalogue.ts) names three
designs for each of twenty fictional places. Fifty-one families yield 3,060 works. Twenty-five
[commissions](selection.ts) bring the total to 3,085, with 6,022 version records. A work counts once
even when several versions match. The 30 staff picks also lead the catalogue. Seven daily picks and
the **Light up the harbor**, **Under glass** and **Rails above the clouds** sets reference the same works.

The sample covers 48 studios, 48 category nodes under nine roots, six tasks, ten tool channels,
18 reported format labels and five declared licences. Try the **Harbor lantern** in two 1.2 exports.
Its GLB lists Blender and Unity. Its FBX lists Unreal Engine. Select the tool, format and terms on
one version together. The work-level union of tools alone cannot establish this combination.
Compatibility and sizes describe these fictional editions.

## Artwork

[Asset illustrations](../assets-data.ts) load from [Storybook R2](../../../../../../fixtures/storybook/README.md).
Most works and all sets use their stable slugs under `assets/v1/<slug>.svg`. The three wide scenes have
their own compositions and matching crops. Object studies, materials, type specimens, sprite sheets
and sound envelopes vary across works. **Lantern trail** and **Paper boat post** reuse the adjacent
Games preview artwork. The posters are independent of interactive file samples.
Keep text, links and controls in the Zone renderer and artwork free of page navigation.

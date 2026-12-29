# Creative asset discovery sample

Open **Zones → Discovery → Assets** in Web Storybook. The home, tool channels, creator pages,
sets and exact-version bookmarks use one development-only catalogue. The configured Zone has its own
[small set of native reads](../../../kernel/fixtures/asset-examples.ts). Shared examples keep the same
Subject IDs. Neither sample delivers a file or grants permission.

## Reproduce the population

[`assetDiscovery(locale)`](../assets-data.ts) is the generator. Loading the story recreates the
sample in memory. It needs no network data, checked-in snapshot, clock or browser randomness.
The English and Chinese catalogues use identical IDs, publication dates, edition order and pictures.
Preview copy uses Simplified Chinese for Chinese locales and English elsewhere.

[Seed 191](versions.ts) selects editions, tools, studios and picture details from stable slugs.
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

[Asset illustrations](../art/assets/index.ts) are drawn when a visible card or banner requests its
image. The three wide scenes have their own compositions and matching crops. Object studies,
materials, type specimens, sprite sheets and sound envelopes vary across editions. The posters are
illustrations independent of the local interactive samples. **Lantern trail** and **Paper boat post**
reuse the adjacent Games preview artwork. The remaining images are original SVG drawings in this fixture.
Keep text, links and controls in the Zone renderer and artwork free of page navigation.

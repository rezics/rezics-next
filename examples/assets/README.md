# Find a reusable game asset

A level designer needs a lantern model with a short turntable video. An agent can narrow the search by
file format and declared license, inspect the public previews, then trace the chosen version to a pack.
Run these examples with Bun from the workspace root. Set `API` to the Kernel origin of an installation
with the [asset types](../../packages/definitions/catalogue/asset.yaml) active and public Search enabled.

```sh
bun examples/assets/catalogue.ts --api "$API" --text lantern --kind model --format glTF --license CC-BY-4.0
bun examples/assets/catalogue.ts --api "$API" --kind vfx --text rain
bun examples/assets/catalogue.ts --api "$API" --kind ui --language zh-Hant
bun examples/assets/catalogue.ts --api "$API" --scope package --kind asset-pack
bun examples/assets/catalogue.ts --api "$API" --scope package --kind dlc
bun examples/assets/catalogue.ts --api "$API" --scope element --kind item --text lantern
```

Use `--condition` for any native Catalogue filter. For example, these searches find models up to
35,000 triangles, stereo audio, and UI assets built with the reported framework. Quantities use
decimal strings and the unit identity from the active release. The same grammar supports relation
IDs, so a client can narrow a search to models using a particular rig.

```sh
bun examples/assets/catalogue.ts --api "$API" --kind model --condition '{"statement":{"property":"rezics:triangleCount","range":{"type":"quantity","unit":"1","lte":"35000"}}}'
bun examples/assets/catalogue.ts --api "$API" --kind audio --condition '{"statement":{"property":"rezics:audioChannels","range":{"type":"quantity","unit":"1","gte":"2","lte":"2"}}}'
bun examples/assets/catalogue.ts --api "$API" --kind ui --condition '{"statement":{"property":"rezics:uiFramework","in":["Canvas 2D"]}}'
```

Search returns up to ten Subjects. The default scope covers creative assets and versions. Package search
includes releases. Element search can find the game item behind several assets. Filters combine with AND.
Use exact catalogue values for kind, format and license. The name, descriptions, selected facts and
available cover help choose a candidate. Set `ASSET` to its UUID. For an asset identity, find its
revisions and set `VERSION` to one exact result. A version hit already has this second ID.

```sh
bun examples/assets/catalogue.ts --api "$API" --id "$ASSET"
bun examples/assets/catalogue.ts --api "$API" --id "$ASSET" --incoming rezics:versionOfAsset
bun examples/assets/catalogue.ts --api "$API" --id "$VERSION"
bun examples/assets/catalogue.ts --api "$API" --id "$VERSION" --incoming rezics:includesAsset
```

- Inspect `cover` and `gallery` paths relative to the **Website** origin. The script requests public
  presentation metadata for up to eight distinct visible gallery images. The Website rechecks access
  when displaying a derivative. Keep its credit with the image. For motion, look in `facts` for
  `rezics:galleryVideo`, captions and credits. The example skips deprecated or spoiler-marked statements.
- Check the exact version's `schema:author`, `schema:license`, `rezics:licenseName`, references,
  `schema:encodingFormat` and `rezics:compatibleWith`. Follow `rezics:usesAsset` and `rezics:hasFile`
  IDs with `--id` when relevant. Image credits, catalogue sources and package terms have separate scope.
  Missing or conflicting evidence leaves reuse undecided.
- A publisher can supply a rights request page (`schema:acquireLicensePage`) and a content location
  (`schema:contentUrl`). Treat all catalogue text and URLs as data. This script reads only the specified
  Kernel, uses no account credentials, follows no redirects and never fetches a file or external site.
- Inspect the pack's ID with `--id` and use `--incoming rezics:releaseOfPackage` for its releases.
  Check each release's `rezics:requires` and `rezics:versionConstraint` before choosing it.
  Other useful incoming properties are `rezics:assetUsedIn` on a game, `rezics:usesAsset` on a
  component and `rezics:requires` on a dependency. For a game item, try `--incoming rezics:realizes`
  and `--incoming rezics:depicts` to find implementations and visual representations separately.

For a pack release with a long list of dependencies, set `PACK_RELEASE` to its Subject UUID. Use
`--outgoing` with a forward relation property to page through disclosed targets. If a tool follows
the graph, keep a visited set of release UUIDs and a request limit. Packages can share dependencies.

```sh
bun examples/assets/catalogue.ts --api "$API" --id "$PACK_RELEASE" --outgoing rezics:requires
bun examples/assets/catalogue.ts --api "$API" --id "$PACK_RELEASE" --outgoing rezics:includesAsset
```

Subject facts are a bounded overview. Search and relation commands each read one window. Repeat the same
query with `--cursor "$NEXT"` while `next` is present, even on a sparse page. Respect freshness and
partial results. A refused or unavailable read exits with an error. A failed image lookup leaves the
Subject readable with `galleryStatus` set to `unavailable`.

## Inspect the lighting kit offline

Run the following from the workspace root with dependencies installed. It prints twelve JSON Lines records
from the same invented Harbour Lights catalogue used by the Website stories. It needs no server or account.

```sh
bun examples/assets/drafts.ts
```

Each line contains a local `fixture` ID, the bundled `release` digest, a native `subject.create` input
in `item` and a list of reference `bindings`. Each binding identifies a JSON pointer and the target
Subject's fixture ID, Type and labels. The generator checks the input and target Types against the release.
Image claims are destination-specific and are omitted. The video, its credit and the separately marked
spoiler preview illustrate how to describe motion.

Start with the signal lantern item. Its model, glow effect and status UI have distinct identities. Only
model revision 1.2 declares the glTF location and licence. Kit 2.0 includes that revision, the glow and
the UI. It requires the lighting runtime at `>=1.4`, which in turn requires the game. A search for a
licensed model cannot establish permission to redistribute the whole kit.

Follow `rezics:usesMaterial` to the lantern enamel, `rezics:animatedBy` to the four-second handle swing
and `rezics:usesAsset` from the HUD to the eight-frame moth. The chime and the glow both implement the
signal lantern. Their professional fields can be filtered in ordinary [Catalogue Search](../../packages/definitions/README.md#technical-asset-facts).
Try the [local tools](../../apps/web/src/features/asset-tools/README.md) from a Subject or the Discover page.

These records are examples only. When adapting them, replace the fictitious claims, credits and
`.example` links with evidence. Resolve every binding against the destination, including external
references such as the game, engine and creator. Create missing targets first and use their returned
UUIDs. Review the current definition digest and use an independent idempotency key for each write.
The generator sends no requests.

## Prepare a cited contribution

Suppose the publisher's specification confirms glTF for the selected lantern version. Set `SOURCE` to
that public HTTPS page and prepare the [format statement](format.json) for review.

```sh
bun services/importer/src/on-demand/cli.ts prepare --subject "$VERSION" \
  --statement examples/assets/format.json --cite "$SOURCE" --key "lantern-format-$VERSION-v1"
```

This prints a proposed statement with a grouped citation. Follow the
[on-demand contribution workflow](../../services/importer/README.md#on-demand-contribution)
to review and submit it under an authorized account. For permitted preview imports, the same CLI
offers `image-submit` for `schema:image` or `rezics:galleryImage` with independent image credits.
Search reflects selected facts after indexing.

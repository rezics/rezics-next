# Look up and distribute released definitions

A contributor normally needs one Type and its permitted fields. Start with the
[current Type directory](#current-type-directory-consumption). For a local field
change, [generate and inspect the bundle](../README.md#change-and-verify-a-definition).
Use [offline distribution](#catalogue-distribution) to package multiple immutable
releases or describe Kinds tied to an exact Type.

## Current Type directory consumption

1. Ask Kernel’s `GET /v1/definitionTypes` for a literal label prefix or an exact
   Type ID. It returns at most 20 results with the immutable release digest, chosen
   label and language, parents and short localized guidance.
2. Read `GET /v1/definitionTypes/{typeId}` for the selected Type. The descriptor
   includes released property value forms, facets and presentation. No whole
   release or catalogue download is needed.
3. Compare the returned release pin with the one on an older statement before
   editing. The directory describes the current selection. Historical releases
   and their pins retain their original meaning. Search owns the separate Kind
   directory for feed and discovery.

Kernel materializes the eight reader locales with shared `pickText` fallback.
Publication still accepts the original label languages. A Type shared across
releases uses the smallest member release digest as its stable descriptor pin.
Adding a locale rebuilds the derived index and leaves releases unchanged.

### Current Type directory cost

The release limits stay at 1,024 Types and 4 MiB. Kernel stages immutable entries
keyed by root in resumable pages of at most 64 Type members with a 65th for
lookahead. It switches the head after completion. A lifecycle step never rewrites
the entire catalogue. Prefix reads use 128-byte radix-edge B-tree ranges with
21-key lookahead. Exact descriptors take one Type point lookup and at most
104 property point lookups. Neither read enumerates release membership.
[Kernel’s directory analysis](../../../services/kernel/src/semantic/docs/catalogues.md#type-directory-read-and-lifecycle-cost)
derives admitted ID depth and composed read and write ceilings.

## Catalogue distribution

`Release1` is a complete immutable release with its original size and construction
bounds. The catalogue command distributes any finite number of these releases
and exact-Type Kind declarations through a content-addressed directory. It
compiles no code, fetches no URIs and activates no native configuration.

### Build a local catalogue

For a catalogue of the bundled Types, save this manifest as
`.temp/definitions-inputs.json` at the repository root.

```json
{
  "releases": ["../packages/definitions/release/rezics.json"],
  "typeKinds": "all"
}
```

Run from the repository root. The script paths below are relative to
`packages/definitions` because the command changes its working directory.

```sh
bun run --cwd packages/definitions catalogue build --input ../../.temp/definitions-inputs.json --output ../../.temp/definitions-catalogue
bun run --cwd packages/definitions catalogue verify --root ../../.temp/definitions-catalogue/root.json
bun run --cwd packages/definitions catalogue lookup --root ../../.temp/definitions-catalogue/root.json --id schema:Book
```

Build prints a `KindCataloguePin`. Verify prints that pin and counts every
reachable node, release and declaration. Lookup returns `found` with the canonical
pin, declaration digest and body and the exact condition and presentation Type
descriptors, or `not-found`. Exit status 0 means success, 2 means a missing Kind
ID and 1 means invalid input, incomplete closure, corruption or I/O failure.
Check stderr on failure. A referenced object missing from storage is an error.

### Choose the release pins

For several releases, list explicit local files.

```json
{
  "releases": ["releases/books.json", "releases/music.json"],
  "declarations": ["kinds/featured-book.json"]
}
```

- `releases` is required and nonempty. `declarations` is optional. Resolve
  relative paths against the manifest. Absolute local paths are also valid.
- Omit `typeKinds` to generate no declarations, use `"all"` for one per Type
  or use exact pins such as
  `[{"releaseDigest":"sha256:<64 lowercase hex>","typeId":"schema:Book"}]`.
- `exactTypeKind` constructs the same canonical declaration using the Type ID,
  labels and optional descriptions, `eligible: true`, precedence zero and the
  same exact Type for condition and presentation.
- Duplicate typed keys fail, including generated and explicit Kind IDs that
  overlap. For shared Types select a single release pin per generated Kind.

### Verify bytes and closure

The output has a closed `root.json` pin and canonical UTF-8 objects under
`objects/<64 lowercase hex>.json`, addressed by `sha256:<hex>`.
The [catalogue/1 root](../schema/catalogue.json) contains only `format`, `kindSpec`,
`reduction` and `directoryDigest`. A [directory node](../schema/catalogue-node.json)
holds ordered, disjoint branch ranges or typed leaf entries. Compare
`declaration:<exact Kind ID>` and `release:<full sha256 digest>` in exact
JavaScript string order without locale sorting or case folding. Root, pin, Kind
and node versions are closed. Reject duplicate JSON names including escaped
duplicates, accessors, unknown fields and noncanonical stored bytes. Authored
JSON may vary in whitespace and key order. Canonical content sets identity.

Sorted entries pack greedily with at most 256 members **and** 256 KiB of canonical
bytes per node. Repeat branch levels until one root remains. Build order cannot
change identity. There is no total limit on Kinds, releases or nodes.

Verify each reachable node and artifact, exact child ranges, ordering, absence of
cycles and repeated subtrees, typed-key uniqueness, release and declaration identities,
closed versions, original release validation and all condition, presentation and
profile references. The same catalogue ID and version must retain identical content.
Shared Type, property and profile IDs across member releases require identical
complete bodies. Reject conflicting versions. Historical releases keep their
original validator, digest and construction compatibility. Only new publications
use the additional construction caps.

Reuse an existing object path only after exact byte comparison. The file adapter
uses fsynced staging files and atomic links without overwriting objects. It renames
the root atomically only after full verification and durability. Interruption may
leave unreachable objects or `.pending` files. The visible root stays complete.
Two concurrent builders can each publish a complete root. This pointer provides
no compare-and-swap guarantee for a native head.

### Use the package API

The server entries `@rezics/definitions` and `@rezics/definitions/catalogue`
export `buildCatalogue`, `verifyCatalogue`, `lookupCatalogueKind`, `exactTypeKind`
and `readCatalogueArtifact`.

- Builders accept `CatalogueArtifactStore` with `read(digest)` and
  `put(digest, bytes)`. Lookup and verification use only
  `CatalogueArtifactReader.read(digest)` returning bytes or `undefined`. These
  interfaces supply storage only. Keep authorization, source evidence and
  capability decisions outside them.
- `@rezics/definitions/catalogue/files` provides local file storage and atomic
  root publication and read helpers.
- The browser root and browser `/catalogue` expose portable types, canonical
  byte and digest helpers and closed data parsers. They import no filesystem,
  native release checker, VM or release compiler.

### Resolve an exact Kind

Follow addressed nodes to the exact declaration, then resolve each exact Type
pin against its accepting release. Keep at most two complete bounded releases
with their original bodies and digests. Presentation contains the exact Type’s
`listPresentation` and either its same-release profile and existing
`LibraryProfilePin` or `null` for unknown. Reject missing references. Do not
invent a legacy pin to represent absence.

Keep the condition Type, presentation Type and actual item Type separate.
Exact-Type membership compares the current admitted canonical item’s actual
Type ID for equality. Its Subject release may differ from the vocabulary pin.
Subtype expansion, label equality and `FilterDocument.type.in` do not implement
this comparison. Native item admission and voting belong to the runtime.

[Kind/1 declarations](../schema/kind.json) use `parseKindDeclaration` and the
shared inert FilterDocument parser. It keeps the 32-leaf, depth-4, OR-16,
IN-64 and qualifier-4 bounds. Exclude owner, Discovery/Resource and unexpanded
saved leaves from public stored meaning. Offline construction currently admits
only exact-Type conditions. A generic filter fails construction even with
`auto.eligible: false`. Check `CATALOGUE_CONDITION_OPERATORS`, `KIND_FORMAT`,
`KIND_REDUCTION` and `requireConstructibleKind`. Parser acceptance alone cannot
attest native predicate support, source authority or consumer currentness.

### Build and verify cost

Build and verify touch only named local inputs and reachable objects. Each release
retains its original limits. Each declaration admits at most 64 KiB and 256
vocabulary references. Each node admits at most 256 entries and 256 KiB.
Regular file sizes and read bounds are checked before decoding. For B bytes
and N typed keys, sorting and packing take O(B + N log N) work with a fixed
packing factor of at most 256 and O(B + N) working data. Run exhaustive
verification during authoring, off the request path.

[Catalogue artifact checks](../test/catalogue-artifacts.test.ts) compile three
bounded shards with 1,152 distinct Types, retain a historical v1 release and
exercise the package’s build, verify and lookup commands, reproducibility,
atomic-root refusal and version, digest, closure and identity corruption.

### Exact lookup cost

One lookup reads a pinned root, addressed node paths, the selected declaration
and at most two bounded release and profile closures. A missing ID needs only its
directory path. Unrelated releases and declarations are never read, hashed or
sorted. For height H, cost is O(H × 256 KiB + selected bounded artifacts).

For example, 200,000 Kinds plus 196 releases with keys of at most 256 UTF-8 bytes
fit count-based packing. The 200,196 entries take 783 leaves, four parents and
one root, or 788 nodes at height three. Lookup needs at most three paths, or
two with a shared release. Longer keys may lower occupancy under the byte bound.
This is a size derivation. The artifact checks also select `scale:T1151`,
record reader requests, bound path reads and reject unrelated release reads.
Native indexed lookup, activation, voting, currentness checks and consumer
integration each require independent runtime evidence.

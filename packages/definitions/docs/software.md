# Software, platforms, models and assets

An application release can be distributed through two stores and point to a file with several
mirrors. Those locations do not create additional software versions. The same release can also ship
in a package whose contents, licence and installation requirements need their own evidence.
For the vocabulary release that makes a property available, see [Definitions releases](releases.md).

## Game and application identity

Catalogue each [game](../catalogue/game.yaml) once as `schema:VideoGame`. For example,
[Digimon Survive](https://www.bandainamcoent.com/games/digimon-survive) is both a visual
novel and a tactical RPG. Give each genre its own cited `schema:genre` statement targeting
a native `skos:Concept`. For visual novels use the
[reviewed game genre scheme](evidence.md#reviewed-classification-correspondence).
[Q689445](https://www.wikidata.org/wiki/Q689445) identifies the meaning of the visual novel
Concept. A correction changes where the game appears, preserving its URL, work rating,
display allowance and private [Library progress](../src/library-profile-design.md#launch-data-and-release-cost).

The public [visual novel filters](../filters/visual-novel.yaml) read the genre selected in
the Global Context. A release qualifies through a represented game with that genre. A VNDB ID,
a route, a tag or a release Type alone cannot establish membership. Use `wdt:P1889` only
between distinct games that tell alternative stories in the same setting or continuity.

An independently distributed editor or launcher is an application. A built-in editor can
remain a feature of its game. [Schema.org](https://schema.org/VideoGame) also classifies a
game as software. For cross-catalogue discovery use `catalogue/applications-and-games` for
both Types and `catalogue/applications` for applications alone. A shared query grants
no additional release fields, storage capacity or distribution rights.

## Application and game releases

Use the relationship to the parent to choose the Type. A shared display word such as “release”
is too broad to distinguish these records.

| Identity | How to link it | What belongs on it |
| --- | --- | --- |
| [Application](../catalogue/software.yaml) `schema:SoftwareApplication` | `rezics:clientOf` for a service and `rezics:currentSoftwareRelease` for the explicitly designated current version | The application’s own developers, maintainers and licence |
| Upstream application release `rezics:SoftwareRelease` | `rezics:releaseOfSoftware` to its application | `schema:softwareVersion`, release date, release notes, files and the credits and licence of that version |
| [Game release](../catalogue/game.yaml) `wd:Q20631656` | `schema:exampleOfWork` to each game or add-on it represents | Its own version, distribution format, status, listing, release credits, licence, notes and exact files |
| [Package release](../catalogue/asset.yaml) `rezics:PackageRelease` | `rezics:releaseOfPackage` to its package | Exact packaged contents, dependency declarations and supported versions |

To correct an application release's parent, replace the selection for `rezics:releaseOfSoftware`
on the release. Omit the target from the [selection address](../../../services/kernel/src/semantic/docs/relations.md).
Both candidates compete for one slot. The selected link remains browsable in both directions.
For a compilation, address each work separately so another game's link can survive the edit.

An application release and a game release share `schema:softwareVersion`, `rezics:releaseNotes`,
`rezics:hasFile` and `rezics:softwareLicense`. The parent relationship determines the appropriate
profile. In this catalogue `wd:Q20631656` is reserved for game distributions. Create one when
the source identifies a particular distribution. A list of platforms and languages alone
cannot establish every combination. Cite the actual application or release licence. Document,
media, source-record and artifact rights remain separate. An installed copy cannot select
the upstream current version.

On a compilation release, select each represented game or add-on once. Each target has its own
`schema:exampleOfWork` statement and optional `wdt:P31` qualifier for completeness. Other edition
profiles retain their own cardinality rules.
`wdt:P155` orders the later release after a specific predecessor and can target either a
CreativeWork or a game release. `wdt:P156` is the chronological inverse.
`rezics:releaseSupersedes` instead points from the current release to the one it replaces.
For VNDB, `releases_supersedes.id` targets `rid` in that direction. Keep the source code of
unresolved predecessors on the admitted `schema:sameAs` qualifier. Never fabricate a target.
Organization succession uses `wdt:P1365` and `wdt:P1366`. A child organization points to its
parent with `wdt:P749`.

[Release supersession](../test/release-supersession.test.ts) and
[software release cases](../test/software-release.test.ts) exercise these distinct relationships.

## Platforms and distribution

A `rezics:Platform` is a service with its own Subject page. Operators, client applications and works
use three directed associations. The platform points to its operating organizations with
`rezics:operatedBy`. An application can identify the platforms it connects to with `rezics:clientOf`.
A work, edition, release or application points to each service listing it with `rezics:distributedOn`.
`schema:gamePlatform` still means a runtime environment. A publisher credit, client, external URL,
personal Copy or local installation cannot establish a public listing.

Record the listing on its exact holder. Qualify it with the platform's public item ID
(`rezics:platformItemId`), HTTPS product page (`rezics:purchaseUrl`), listing language
(`schema:inLanguage`) and market (`rezics:market`, an administrative area) when known.
Each qualifier can occur once per statement. The platform and optional market identify the relation slot.
Separate versions and formats can have their own Edition or Release. Multiple selections may share
one slot. Removing a superseded listing uses the normal Context selection. Unlisting has no effect
on someone's holdings or files. A link can be absent, including on a free distribution.

A public game index combines the VideoGame Type with an item filter on `rezics:distributedOn`.
Choose the Platform Subject ID in the catalogue being edited. A Zone stores this condition on a
TypeList within the released `game/all` scope. No platform name or deployment-specific ID ships
in a saved Definitions filter. The same property, filter and inverse reader work for other media.
The released `catalogue/*` scopes let a Zone include platforms, organizations, people, software,
music, television seasons and episodes, and concepts. A topic glossary can narrow Concepts by scheme or broader concept.

Every currently listed Type supports [private Copies](../../../docs/capabilities/library/README.md). Preserve the
Type’s own [Library profile](authoring.md#library-profiles) when it has tracking capabilities.
The shared `catalogue.copies` profile supplies digital and physical holdings only. A Copy refers
to exactly the recorded Subject. Owning a series adds no volumes. A work’s release inherits no
personal holdings.

The name REZICS confers no authority. The platform and its listings use ordinary Subjects. Only
[Commerce](../../../docs/capabilities/economy/commerce.md) supplies a native purchase action. An external store link
remains external even when its label matches an internal service. A [Zone](../../../docs/capabilities/zones/README.md)
can present a publisher's catalogue without owning the seller, offers or delivery.

## AI models

The [AI catalogue](../catalogue/ai.yaml) distinguishes a family, a model and an exact release.

| Subject | Example | Facts |
| --- | --- | --- |
| `rezics:AIModelFamily` | Drift | Related models share a family name. The family has no downloadable copy. |
| `rezics:AIModel` | Drift 2 | `rezics:modelInFamily` points to Drift. A model can have multiple snapshots. |
| `rezics:AIModelRelease` | Drift 2, February snapshot | `rezics:releaseOfAIModel` points to Drift 2. `rezics:versionLabel` preserves the provider’s identifier. |

Use `wdt:P178` for a developer credit and `schema:SoftwareApplication` for the chat application.
Record a cited licence or platform listing on its exact holder. Model weights can be linked to a
specific release with `rezics:hasFile`. Keep the provider’s mutable aliases separate from a fixed
snapshot. In particular, the publication date of a message cannot establish its generating release.

The `catalogue/ai-models` filter includes all three Types. A reader can browse from family to
model to snapshot through inverse links. Each model and each release has its own private Copies.
[Conversation](../../../docs/capabilities/knowledge/conversations.md) records the generation claim on the individual turn.
A reference to a model in the topic or text establishes no such claim.

## Benchmarks

A [Benchmark](../catalogue/benchmark.yaml) identifies a repeatable evaluation method in any field.
For example, a storage latency protocol and a suite combining several protocols can each have
a `rezics:Benchmark` Subject. Search `catalogue/benchmarks` for the methods, suites and editions.
A tool that implements a method keeps its own identity.

| Evidence | Property |
| --- | --- |
| People or organizations credited with the method | `schema:author` for authors, `wdt:P178` for developers and `schema:contributor` for other roles |
| What the method measures and where it applies | `rezics:benchmarkScope` and topic Concepts on `schema:keywords` |
| Public procedure and conditions | `rezics:benchmarkMethod` |
| Measure, unit and interpretation | `rezics:benchmarkMetric`, one statement per measure and language |
| Public specification and sources | `schema:url` for the official page, `wdt:P973` for documentation and `schema:citation` for works the specification cites |
| Date, language and terms | `schema:datePublished`, `schema:inLanguage`, `rezics:licenseName` and `schema:license` |

Keep the language and source of each statement. Cite a fact in its reference group even when
the Subject also links to the source. Attach an independently identified edition to the original
Benchmark with `rezics:versionOfBenchmark` and give the edition its own `rezics:versionLabel`.
From a suite use `rezics:includesBenchmark` for each component, qualifying its `schema:position`
when known. Target the exact edition if specified. Both relations are acyclic and expose inverse
links to editions and containing suites, respectively.

The [evaluation workspace](../../../docs/capabilities/benchmarks.md) owns publisher-specific versions, tasks,
scoring rules, submissions and results. Publishing there does not require creating a new Catalogue
edition. A revision to a Wiki fact cannot change an existing run. Keep private inputs, answer keys,
votes and reader responses out of public statements and references.

## Creative assets and packages

The [asset vocabulary](../catalogue/asset.yaml) keeps reusable work independent of its distribution.
Use a Subject when the creation has its own identity. A single model can appear in many games and
packs. A creator can also catalogue an asset before any game uses it.

| Subject | Typical statement on this Subject |
| --- | --- |
| `rezics:CreativeAsset` | A lantern model `rezics:depicts` a game item and `rezics:assetUsedIn` names a game. |
| `rezics:AssetVersion` | Revision 1.2 points to the model with `rezics:versionOfAsset` and names its glTF format. |
| `rezics:GameElement` | The signal lantern item identifies its game with `rezics:elementOf`. Its model and effect can both point to it with `rezics:realizes`. |
| `rezics:Package` | A mod, DLC, library or asset pack identifies the work it distributes with `rezics:packagesWork` when that work has an independent identity. |
| `rezics:PackageRelease` | Kit 2.0 points to its package with `rezics:releaseOfPackage` and lists exact contents and dependencies. |

Choose one primary `rezics:assetKind`, `rezics:packageKind` or `rezics:elementKind` from the released
codes. Use ordinary tags for finer distinctions. Record a publisher's version in `rezics:versionLabel`.
Source-record versions remain on the source record. The four reusable work Types support personal Copies.
The game element is a reference point in the game world. A file with an independent catalogue identity
can be linked through `rezics:hasFile` to `schema:MediaObject`.

An asset links to its components with `rezics:usesAsset`, to a variant's base with `rezics:variantOf`
and to a source work with `schema:isBasedOn`. A package declares what ships through
`rezics:includesAsset` and `rezics:includesPackage`. Use `rezics:requires` for prerequisites.
Recommendations, suggestions, conflicts, provisions, replacements and compatibility each have separate
properties. Keep at most one publisher expression in `rezics:versionConstraint` on an eligible edge.
Constraints are verbatim catalogue evidence. A release can provide a capability identified by
`skos:Concept`. Declare the required capability on the consumer and the advertised version on the
provider. The [shared solver](../../distribution/README.md) evaluates release-level declarations with
caller-supplied constraints and environment facts. A package identity cannot supply a missing
release declaration. Installation decisions belong to a client.

For in-game links, `rezics:elementVariantOf` points from a costume or variant to its base element
and `rezics:usesElement` can connect a skill to an item. Neither relation implies an installation
requirement. Link visual representations and implementations to those elements separately.

On each identity, cite the creator, format and applicable terms independently. Both `rezics:licenseName`
and `schema:license` require a `schema:url` reference. A licence page, a rights request page
(`schema:acquireLicensePage`) and a file location (`schema:contentUrl`) are separate HTTPS destinations.
An encoding format qualifier can identify the format at one location. Search uses the selected facts
on that Subject. No rights propagate from another revision, a package, a preview or a linked file.
Use existing cover, gallery image and video statements for previews with their own sources and credits.
See [editing](../../../docs/capabilities/catalogue/create.md#assets-and-packages) and
[agent discovery](../../../examples/assets/README.md) for the end-to-end example.

## Technical asset facts

Keep the broad `rezics:assetKind` stable across tools. Record a more precise source term such as
HUD, terrain or footstep in `rezics:assetSubtype` and the authoring application in
`rezics:creationTool`. Both allow multiple values. An asset kind guides the order of the fields.
Hybrids such as an animated UI sheet can use any applicable field on the Type.

| For this representation | Useful facts |
| --- | --- |
| Model or rig | Triangle, vertex, mesh, material, bone, morph target and UV set counts, LOD index and skinning method |
| Texture, material or shader | Dimensions, bit depth, colour space, channel, compression, alpha mode, shading model, pipeline and shader language |
| Animation, clip or sprite | Frame rate and count, duration, loop mode and sheet columns and rows |
| Effect | Simultaneous particle limit, continuous emission rate, lifetime, simulation space and blend mode |
| Sound or voice | Sample rate, channels, codec, bit depth, duration and loop mode |
| Interface, font, scene or script | UI framework, font family and weight, projection mode and script language |

Keep measured counts and settings on the exact version they describe. For example, report a triangulated
mesh using `rezics:triangleCount` with amount `+30048` and unit `1`. A range filter on that property
uses the same unit and decimal bounds. Counts are integers. Durations use seconds (`wd:Q11574`).
Other unit identities are `rezics:pixel`, `rezics:bit`, `rezics:hertz`, `rezics:framesPerSecond` and
`rezics:particlesPerSecond`. Use expanded unit IRIs in statements. Code filters match the reported text.
Keep missing measurements absent. A preview's renderer, resampling or defaults cannot supply them.

Link the consumer to its component with `rezics:usesRig`, `rezics:usesMaterial`, `rezics:usesTexture`,
`rezics:usesShader` or `rezics:animatedBy`. Use `rezics:replacesAsset` for an override and
`rezics:requires` on a package for an installation prerequisite. A game element may identify a character
with `rezics:elementCharacter` or a larger element with `rezics:partOfElement`. The same released
properties supply direct facts, inverse discovery and native filters for interactive and programmatic clients.

For [material variants in a model](../../distribution/INTAKE.md#review-material-variants), put
the default `rezics:usesMaterial` links on the model version. A named in-file choice is a
`rezics:CreativeAsset` of kind `model`. Its `rezics:variantOf` targets that exact version and
can carry the one-based `schema:position` in the published choice list. Keep the choice’s
explicit assignments on its own `rezics:usesMaterial` statements. Each `rezics:meshPrimitive`
qualifier pairs a zero-based mesh index with a zero-based primitive index within that mesh,
such as `0/1`. Repeat the whole pair when one material applies to several primitives.
Search matches direct assignments. Follow the base version for defaults and file evidence.

For file-wide facts, URL-specific attributes and the limits of a checksum match, see
[Catalogue files and release groups](works.md#catalogue-files-and-release-groups).

### Record an audio version

Use a `schema:MusicRecording` for one recorded performance. An edit, loop or alternate mix delivered
as a reusable file has a `rezics:AssetVersion` with `rezics:assetKind` set to `audio`,
`rezics:assetSubtype` set to `music` and `rezics:sourceRecording` pointing to that performance.
The inverse `rezics:recordingAssetVersion` finds those versions from the recording. Use the selected
version's own provenance, permission and credit. Cite the source of each measurement.

| Version fact | Example | Meaning |
| --- | --- | --- |
| `rezics:bpm` | `+78.5` in `https://rezics.com/vocab/beatsPerMinute` | Positive tempo, including fractional beats per minute |
| `rezics:sampleRate` | `+48000` in `https://rezics.com/vocab/hertz` | Audio sample frames per second |
| `rezics:loopMode` | `loop` or `once` | Explicit playback intent |
| `rezics:loopStartFrame` | `+24000` in unit `1` | First frame in the repeat, counted from zero |
| `rezics:loopEndFrame` | `+96000` in unit `1` | First frame after the repeat |

The example repeats the passage from 0.5 seconds up to 2 seconds. Count each multichannel
frame once. Both frame numbers are exact integers at the source sample rate. For a marked passage,
supply the pair in increasing order within the source duration. For a full-file repeat, use
`loop` without endpoints. The `once` mode disallows endpoints. Leave unknown facts absent.
The delivery service checks the pair against the particular audio upload.

Use [shared Concepts](../../operations/subject-choice.md#install-scene-concepts) for moods,
instrumentation and similar descriptions. The selected About article can describe a whole scene,
such as the first quiet moment after a battle. Classify each applicable Subject directly. A
recording's tags and commentary do not establish facts about a particular version's loop or license.

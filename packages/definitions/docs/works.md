# Works, editions, releases and parts

A publisher moves a chapter from the main text to an appendix in a later edition. Both
editions point to the same Chapter. Each placement records its own position and chapter kind.
The reader can compare the editions even if neither text is hosted. If the text identifies
a genuinely different work, preserve that identity and cite the relationship separately.

## Decide what the evidence identifies

| Evidence | Record and relationship |
| --- | --- |
| Title of a book and its original credits | `schema:Book` for the Work. Its title need not name a particular printing. |
| Translated paperback | `bf:Instance` for the Edition, linked to the Work via `schema:exampleOfWork`. Record translator, publisher, language and distribution format (`wdt:P437`) on that Edition. |
| Novel serialized across issues | Put the serialized form Concept on the Work’s `wdt:P7937`. [Book lifecycle](../../../services/kernel/src/semantic/book-lifecycle.md) owns the publication scheme and status evidence. |
| A song, its recorded performance and two albums containing the recording | Keep composition, recording, album and release identities separate. Put each track number on the relevant placement. A track number proves no physical medium. |
| A specific game release, game edition or bundle | Distinguish a published version from a collection of included works. See [software versions](software.md#application-and-game-releases). |
| A store page, file or personal holding | Use a [listing](software.md#platforms-and-distribution), [file](#catalogue-files-and-release-groups) or [Copy](../../../docs/capabilities/library/README.md) for the corresponding claim. |

A Work may explicitly select `rezics:representativeEdition` from `bf:Instance`,
`rezics:AnimeRelease` or `wd:Q20631656`. The `schema:inLanguage` qualifier distinguishes
choices for different languages. A cover read follows that holder’s selection directly.
The relationship transfers no measurements, credits, Library facts or access.

`schema:creativeWorkStatus` is a Concept classification on Book Works, VideoGame Works,
their `wd:Q689445` subtype, `wd:Q20631656`, AnimeRelease and Book Editions.
An optional `schema:startDate` qualifier dates the status at the source’s precision.
Do not generalize it to every CreativeWork. Source-record `schema:version` identifies the
source record’s revision. It cannot label a cut or edition.

## Catalogue parts

The [part schema](../catalogue/parts.yaml) and the domain schemas compile admissible ranges,
qualifiers, order and inverse metadata. Write on the named holder. Read an inverse where one
is defined. Only a disclosed statement establishes the occurrence.

The [collection profile](authoring.md#choose-a-collection-stream) selects the default order
from those statements. An album reads its tracks directly. A TV season reads the episodes
that link to it. Reuse the same statements when displaying, playing or navigating the list.
Use a Library `rezics:Collection` for a personal mix with its own order.

| Holder | Property | Target |
| --- | --- | --- |
| Book, edition, comic series, volume or document | `rezics:chapter` | Chapter, including a serial chapter before any volume exists |
| Album or music release | `schema:track` | MusicComposition or MusicRecording |
| Recording | `schema:recordingOf` | MusicComposition |
| Season or episode | `schema:isPartOf` | TVSeries, or TVSeason for an episode only |
| Movie, episode or video | `rezics:scene` | Scene or segment |
| Story arc | `rezics:arcPart` | Chapter, Episode or Scene, including across seasons |
| Game, add-on, route, quest or level | `rezics:gamePart` | Chapter, GameRoute, GameQuest, GameLevel or GameEnding |
| Route, quest or level | `rezics:gameChoice` | A reachable part, with an optional branch condition |
| GameEdition, GameBundle or add-on | `rezics:editionOfGame`, `rezics:bundleOfGame` or `wdt:P8646` | Base game |
| GameEdition or GameBundle | `rezics:includedWork` | Identified included work, including an add-on |
| Gallery owner | `rezics:galleryVideo` or `rezics:galleryArtwork` | VideoWork or CreativeAsset |
| MusicEvent | `rezics:programme` | Another session or a Performance |
| Performance | `rezics:performedWork` or `rezics:performanceRecording` | Set list entry or an audio or video recording |
| Application, model, release or component | `rezics:softwarePart`, `rezics:documentation` | Module, extension, package or DocumentWork |
| Software or model release | `rezics:releaseNotes` | DocumentWork |
| Recipe | `rezics:recipeStep` | RecipeStep with an optional locator into the instructions |
| Recipe or step | `rezics:relatedRecipe` | Another Recipe |

A separate `wdt:P642` Concept distinguishes repeated placements of one target where that qualifier
is admitted. Keep `schema:position` editable independently. A TVSeries can contain a special
directly. A Season cannot contain another Season. The picker, creation validator and candidate
validator share [effectiveRelationTargets](../src/portable.ts) for that screen hierarchy.

### Chapter placement and hosted reading

Each `rezics:chapter` placement accepts one optional `rezics:chapterKind` Concept.
The [reviewed inventory](../src/reviewed-vocabulary.json) supplies main text, extra, prologue, epilogue
and appendix in the scheme `https://rezics.com/schemes/chapter-kind`. A missing qualifier means
unclassified. `schema:position` and the `wdt:P642` repeated-placement key keep their independent
meanings. Ordinary tags and character appearances belong to the Chapter itself through
`schema:keywords` and `schema:character`.

A Chapter's optional `rezics:hostedChapter` identifies an exact REZICS reading. Its optional
`rezics:chapterPlacement` names the UUID of the selected `rezics:chapter` statement. Recheck the
holder, Chapter, current placement and published occurrence before applying that placement’s kind.
Replacing the statement invalidates that evidence until an editor confirms the new selection.

### Series and story arcs

Series membership uses `wdt:P179` on the creative work, with the ordinal in `schema:position`.
A curated list does not establish series membership. A `schema:BookSeries` has its own name,
alternate names, publisher, start and end dates, part count, links and source evidence.

- `wdt:P5732` records the exact Bangumi subject identifier of the series.
- `schema:datePublished` records its own publication or first release at the supplied precision.
- `schema:abstract` contains its [Description](evidence.md#subject-reading-and-citations) as a
  language-tagged Content document. A series keeps its own description and date independently of its members.

The [series profile cases](../test/series-profile.test.ts) cover admission, citations, datatypes
and historical loading. Native publication needs a separate catalogue journey.

A [StoryArc](https://www.wikidata.org/wiki/Q2620972) has Type `wd:Q2620972`. CreativeWork
and its series profiles use `rezics:storyArc`, an acyclic membership relation ordered by
`schema:position`. Preserve episode or chapter numbering in the `rezics:firstPart` and
`rezics:lastPart` strings. The inverse names the work.

A credit or appearance can name its arc through `wdt:P518`. A relation page still filters by
one Subject ID. Values from both declared qualifiers share the same index range and deduplicate
per statement. A changed filter list requires rebuilding the
[Semantic projections](../../../services/kernel/src/semantic/docs/relations.md).

### A work used inside another work

A recording played in the opening and again during a scene has two separately cited uses.
`rezics:usesMusic` accepts a composition, recording, album or release. Roles distinguish opening,
ending, theme, insert song, score, soundtrack, image song, character song, promotion or sample.
Use `rezics:featuresWork` for a depiction, excerpt, sample, quotation, reference, adaptation or
tribute. A direct adaptation and a [stylistic comparison](relations.md#compare-or-classify-a-work)
are independently supported claims.

Use `wdt:P518` for an identified part or version, `rezics:versionConstraint` for a supplied
version description and `wdt:P1932` for credited spelling. Keep timecode, section locator, spoiler
level and evidence with the individual use. A direct quotation can use `schema:about` for a
supported target, including a component, recipe, event, application or model. Its reference
group identifies the edition and location consulted.

## Screen works

Use `schema:TVSeries` for a whole series or programme, including animation, dramas and online variety
shows. Use `schema:TVSeason` for a season and `schema:Episode` for an installment or special.
Link each part to its immediate parent through [the screen hierarchy](#catalogue-parts).
Each has its own credits, ratings and viewing history. A film or short film uses `schema:Movie`.
An episode or film can carry its own [watch links](#video-works). Trailers, clips and interviews
belong to their own VideoWork records, linked from a gallery.

## Anime publication releases

`rezics:AnimeRelease` (`https://rezics.com/vocab/AnimeRelease`) names an independently
identifiable published anime version under `schema:CreativeWork`. The
[release comparison](../../../docs/research/index/anime-releases.md) explains the narrow
ADR-0031 exception for this local term. No reviewed standard class matched this meaning. The
release has no exact Wikidata mapping. Its Schema.org CreativeWork correspondence is for display.
Movie, Book Edition and game release remain distinct and supply no inherited Library profile.

Do not manufacture a release for each combination of format, platform and language.
One release may contain several languages. A playback file, screening or personal Copy alone
supplies no release identity.

- Link a single-work release with `schema:exampleOfWork` to the actual series, film, season
  or episode. An anthology uses `bf:hasPart` with inverse metadata `bf:partOf` to retain
  each included work.
- When the evidence names a film distributor, credit that Person or Organization on the
  release with `marcrel:fds`. Preserve language, format, date precision, credited name,
  position, detailed role and references at their actual scope. Do not copy work credits.
- The release can appear among a work’s editions and in Collections. Its `catalogue.copies`
  profile accepts a Copy. Tracking and viewing sessions belong to the actual work, season
  or episode. A label, list placement or listing cannot start progress.

[Anime release acceptance](../src/anime-release-acceptance.md) fixes native cases for standalone
and anthology releases, all eight locales, saved filters, Context defaults, Zone presentation,
ten and one hundred manifests and the anonymous, editor, Context acceptor and suspended personas.
Use the real release, returned IDs and native create, propose, accept, adopt and read outcomes.
No guessed provider binding or per-domain backend can establish that evidence.

## Video works

Create a `rezics:VideoWork` for an independently identified video, including a trailer, walkthrough,
music video or recorded performance. Supply a title in its own language. A destination is optional.
Keep credits, release date, cited duration in seconds, scenes and music on the work. A digital file can
be identified separately through `schema:associatedMedia`. Neither a new encode nor another language
track creates a new work. The `video.work` Library profile records watching states and optional progress
in minutes. Resume positions belong to the viewer and the exact cut.

On VideoWork, `rezics:videoForm` is an optional single string. Use `video` for ordinary videos such as
tutorials and clips, and `standalone` for self-contained works such as video essays. Omit an unknown form.
The [overview](../../../docs/capabilities/catalogue/overview.md) defaults to ordinary viewing in that case.
A correction changes the classification on the same Subject, preserving links, ratings and progress.
A gallery role describes one appearance and supplies no evidence of the video's form.

Use one `rezics:watchUrl` statement per public HTTPS destination. Cite at least one public HTTPS
`schema:url` in its reference groups. Add further evidence to the same destination. Keep private
addresses, upload and player routes, access tokens, signed URLs and expiring grants out of both fields.
`catalogueWatchUrl` checks syntax only. Use `checkSubjectInput` for a new work and
`checkStatementInput` with its holder Type for a proposal. Leave unverified details absent.

| Optional qualifier | Evidence on this destination |
| --- | --- |
| `schema:inLanguage` | One tag per audio language, such as `ja` or `zh-Hans` |
| `schema:subtitleLanguage` | One tag per subtitle language |
| `rezics:watchStatus` | One of `official` and `unofficial` |
| `schema:version` | One cited edition or cut label, up to 250 characters |
| `rezics:watchTimeline` | One lowercase public timeline UUID with evidence of exact correspondence |

A citation grants no playback rights. Only the [delivery authority](../../../services/kernel/src/content/video/operations.md)
can verify a current timeline match. URL, title, status and duration alone cannot establish one.
A cut can predate hosting. Keep its UUID when proposing the same edit in Studio. A conflicting
cut on another spelling of that destination withholds time alignment. Use [video references](../../../docs/capabilities/creation/video.md)
to distinguish a fixed destination from a cut that can move between encodings.

When the host Type admits `rezics:galleryVideo`, link the work by Subject ID. Use
`rezics:galleryVideoPurpose` for the role of that appearance. Released roles are `trailer`, `mv`,
`opening`, `ending`, `promo`, `clip`, `teaser`, `gameplay`, `demo`, `tutorial`, `showcase`, `interview`,
`behind_the_scenes` and `performance`. Keep a distinct `wdt:P642` listing key and `schema:position`
for each repeat. Use preferred rank on the particular appearance to feature it. A role alone
does not select a featured item. Screenshots can use `rezics:galleryImage` directly.

## Catalogue files and release groups

An anime file is a `schema:MediaObject`. A release group from AniDB uses
`rezics:ReleaseGroup`, a specialized Organization. The work and the publication release
retain their own identities. `wd:Q55327` is not the release-group class.

Use `wdt:P4092` for each exact checksum string and `rezics:hashAlgorithm` for its algorithm.
Matching strings alone cannot merge files. Use `wdt:P3575` for the exact byte count.
Keep reported codec and quality codes on `rezics:codec` and `rezics:fileQuality`, including
unknown codes for review. Preserve the language in `schema:inLanguage`. The directed
`schema:encodesCreativeWork`, `schema:associatedMedia` and `rezics:releaseGroup` statements
link a file, episode, release and group as separately cited records. No such link proves
possession, download permission, playback, entitlement or watched progress.

An asset, version, package or release can identify a file with `rezics:hasFile` independently
of its hosts. The inverse supports discovery.

An exact file may carry several `schema:contentUrl` statements and its own `schema:encodingFormat`.
Search a MediaObject by `wdt:P4092`, format or byte quantity. Keep the algorithm qualifier on the
checksum.

On a direct HTTPS location use `schema:encodingFormat` for its encoding, a single `schema:sha256`
for 64 hexadecimal digits and a single `wdt:P3575` for exact positive whole bytes in Q8799 within
the safe integer range. These qualifiers apply to that URL only. File-wide facts can supply the
digest and length on a MediaObject. A [client](../../distribution/ARTIFACTS.md) can try multiple
locations for the same verified bytes, including a pinned GitHub Release asset.

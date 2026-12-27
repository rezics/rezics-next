# Subjects and sources in Storybook

Check overview, individual sources, alternate views and relations. [Coverage map](README.md)

## Creative assets and software

| Decision | Viewer | Story |
| --- | --- | --- |
| Choose 3D models. Limit glTF results to 35,000 triangles and CC-BY-4.0. Follow the matching lantern version in apps/web/src/stories/discover/search/creative-assets.stories.tsx#LanternVersion. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#Browse |
| Compare North Quay lantern 1.2 with 1.1. Distinguish the GLB file record from the published glTF location. | signed in | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#ReusableLantern |
| Check the sprite sheet’s 4 × 2 grid and 32 px cells before applying local PNG details to the draft. | contributor | apps/web/src/stories/catalogue/changes-and-corrections/catalogue-create.stories.tsx#AssetFileDetails |
| Pick the Linux build from same-name ZIP files in one Fieldnotes release. Check the selected file’s requirements. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#BuildChoices |
| Compare two GLBs against a 35,000 triangle budget. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#InspectModel |
| Identify the 32 px grid among two moth sheets. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#InspectSheet |
| Limit triangles when the format choices are unavailable. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#ModelWithoutOptions |
| Choose a sprite grid while the format choices are loading. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#SheetWhilePreparing |
| Distinguish Winter Notes releases with the same name by version and date. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#WinterNotesHistory |
| Add the first summary to Paper Clock and return to its entry. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#FirstSummary |

## Ratings and classification

| Decision | Viewer | Story |
| --- | --- | --- |
| Rate how distinct the two narrators sound on a 0–4 scale alongside the overall book rating. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#NarrationRating |
| Find the cited writing style score on a five-point scale when the overall question has the same label. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#CitedWritingStyle |
| Check what “Time loop” means without leaving a tag assessment in progress. | signed in | apps/web/src/stories/subjects/work-profiles/work-tag-reading.stories.tsx#AssessTags |

## Subject Sources visit

The Upstream updates region on the Global Subject Sources route is covered by the illustrative
`apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx` exports `RecentReports`, `ContributorFormOpen`
and `UnavailableRead`. The stories use the same disclosure, contributor form and retry controls at desktop and
phone widths. The [Imports acceptance inventory](../../../../docs/areas/imports.capabilities.md#on-demand-contribution-acceptance)
links the installed Web and native checks.

## Subject by ID

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id.tsx | populated | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id.tsx | populated | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | Library Collection menu open | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Subject by ID and slug

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Library Collection menu open | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id_.$slug.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | cover viewer | member or visitor as applicable | missing | missing |

### Realm readings

Start in [Realm Works](realms.md#realm-by-address) or open the novel by ID and slug. Follow Sources from that reading.

| Decision | Viewer | Story |
| --- | --- | --- |
| Check the east club’s selected synopsis and citation. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#SelectedNovel |
| Compare the west club’s inherited reading of the same novel. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#Inherited |
| Decide where to go when access changes on the way to Sources. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#AccessLostAtSources |
| Identify the selected Realm and compare the global fallback. | signed in | apps/web/src/stories/subjects/subject-page/subject-context.stories.tsx#SelectedRealm, apps/web/src/stories/subjects/subject-page/subject-context.stories.tsx#GlobalFallback |

## Named Subject view

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Relations by ID and slug

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated | anonymous | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated | member | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Relations by ID

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated | anonymous | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated | member | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | cover viewer | member or visitor as applicable | missing | missing |

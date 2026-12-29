# Which package does this translation require?

[Current contract](../../capabilities/catalogue/games.md#choose-a-release-for-a-language-or-patch)

**Follow the prerequisite named by the translation’s own statement.** A citation answers
who reported the requirement. Opening the related record answers which item they meant.
Both can matter when two items share a name and a version number.

## Where the older comparison stopped

In the [fictional Web example](../../../apps/web/src/stories/subjects/visual-novels/visual-novel.stories.tsx),
choose the June Windows release of *The Ferryman’s Letters*. Compare the Traditional
Chinese pack with the bilingual reader. The [version and language comparison](editionfit.md)
already distinguishes their requirements. On both desktop and phone, expanding
**Parallel text runtime · 4.0** previously exposed a citation for the bilingual reader.
There was no link to the runtime. The comparison had validated the related record’s
identifier, then discarded it.

Under **Also requires**, follow the name to the Jade Ferry record. Use **Sources**
beside it to inspect the separate citation. The 4.0 belongs to the bilingual reader’s
requirement. It does not establish that the catalogue has a release of that version.
Browser Back and the destination’s **Return to the source page** bring the reader
back to the same requirement when the current records still support it.

## Where the name gives the wrong answer

On the Linux release, compare Atkinson on the first page with Vollkorn after row 20.
Retry the interrupted page. Both list *Parallel text runtime · 4.0*. The short references
differ because the two public targets differ. Atkinson points to North Quay, while
Vollkorn points to Jade Ferry. Even after paging back, opening Vollkorn’s requirement
should reach Jade Ferry. A search for the displayed text could send the reader to
North Quay instead.

Reverse the decision if the catalogue redirects Jade Ferry to the other item. The
old label can still appear in the related data. Retire that link, explain the missing
requirement and leave the comparison available. If the package now explicitly names
another record, let the reader choose the new link. Give the change notice focus
instead of treating a namesake as a successful return.

## Public reference points

- Steamworks [AddDependency](https://partner.steamgames.com/doc/api/ISteamUGC#AddDependency)
  distinguishes the parent and child item IDs. For ordinary Workshop items the
  dependency is displayed on the web. [GetQueryUGCChildren](https://partner.steamgames.com/doc/api/ISteamUGC#GetQueryUGCChildren)
  returns child identities, which can also describe collection members. The relationship
  matters as much as the identities. This comparison follows only a direct requirement.
- CKAN’s [metadata specification](https://github.com/KSP-CKAN/CKAN/blob/0c7a46ffccbd3300e56ffef0e3be0d7b48326733/Spec.md#relationships)
  and [CkanModule](https://github.com/KSP-CKAN/CKAN/blob/0c7a46ffccbd3300e56ffef0e3be0d7b48326733/Core/Types/CkanModule.cs)
  at [0c7a46f, MIT](https://github.com/KSP-CKAN/CKAN/blob/0c7a46ffccbd3300e56ffef0e3be0d7b48326733/LICENSE.md)
  separate the module identifier from dependency descriptors and recommendations.
  A catalogue that resolves alternatives needs more information than a single visible
  claim. REZICS can show the stated target without selecting a substitute.

These comparisons use public documentation and source. The worked journeys use
synthetic records. The [release reader](../../../apps/web/src/features/catalogue/game-reader/README.md#packages-for-one-release)
uses the existing public package preview. Displaying a link costs no extra request.
The destination owns its own current read. The release page does not traverse the
dependency graph or establish compatibility.

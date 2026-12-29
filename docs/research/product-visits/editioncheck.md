# Which edition does this translation need?

[Current contract](../../capabilities/catalogue/games.md#choose-a-release-for-a-language-or-patch)

**Use the release catalogue to shortlist a translation when a reader already knows
their edition.** Keep the specialist catalogue for finding every partial translation,
and check the publisher for the actual build and region. Two packages can both list
Traditional Chinese, require the same Windows release and still make different demands
on its version.

## What the sources establish

These observations come from public documentation and versioned source. They describe
the records or controls available to their authors. No account, provider catalogue
import, installed copy or executable was involved.

| Public reference | Operation and consequence |
| --- | --- |
| [VNDB Kana, POST /release](https://api.vndb.org/kana#post-release) | Filter by language, platform and patch status. On a release, the machine translation flag belongs to a language. Trial, partial and complete coverage belongs to each linked novel. A bundle can therefore give different answers for two novels. A patch flag alone supplies no exact base version. |
| [Steamworks localization](https://partner.steamgames.com/doc/store/localization) and [branches](https://partner.steamgames.com/doc/store/application/branches) | Publishers distinguish interface, subtitles and full audio. Language content can share a depot or use separate depots. Publishing a build to a branch is a separate choice. A listed language leaves both the distribution arrangement and the reader’s current build open. |
| [Nintendo language selection](https://en-americas-support.nintendo.com/app/answers/detail/a_id/22354/~/can-i-play-my-game-in-another-language) and [regional compatibility](https://en-americas-support.nintendo.com/app/answers/detail/a_id/22283/p/989/c/286) | The console language can supply the default when the software supports it. The Americas FAQ directs readers to packaging or support information for region and requires matching regions for DLC. A title and console name cannot settle a regional add-on question. |
| CKAN [metadata specification](https://github.com/KSP-CKAN/CKAN/blob/0c7a46ffccbd3300e56ffef0e3be0d7b48326733/Spec.md) and [CkanModule](https://github.com/KSP-CKAN/CKAN/blob/0c7a46ffccbd3300e56ffef0e3be0d7b48326733/Core/Types/CkanModule.cs) at [0c7a46f, MIT](https://github.com/KSP-CKAN/CKAN/blob/0c7a46ffccbd3300e56ffef0e3be0d7b48326733/LICENSE.md) | Dependencies use identifiers. The module records its own version, dependency descriptors, target game version, bounds and strictness separately. The specification gives a two-part game version a particular matching rule. Importing that rule into an arbitrary translation’s free-text version requirement could turn an unknown into a false match. |

## The choice that changes the answer

In the [fictional Web example](../../../apps/web/src/stories/subjects/visual-novels/visual-novel.stories.tsx),
start at *The Ferryman’s Letters* and choose **Releases**, Windows and Traditional Chinese.
August appears. Use **Show all languages** to see June on the same page. Both releases
have the same displayed title. June lists English and has published version 1.0.

Open June’s package list and compare two entries. The Traditional Chinese language
pack has package version 3.1 and cites game version 1.0. The bilingual reader has
package version 2.0, cites `>=1.1` and also names a parallel text runtime at 4.0.
For someone checking June 1.0, start with the first citation. On desktop read both
columns together. On a phone check the same fields in sequence. Expand **Sources** for
the claim in doubt. Open the bilingual package, then use its source return to check
the June release and both choices again. No plot, character or ending is needed.

**Reverse the choice.** Suppose the reader actually has the August Windows distribution
at 1.2. That number might seem to satisfy the second requirement. Its dependency still
names June. Inspect August’s own language listing first. The Switch cartridge also lists
Traditional Chinese, and neither Windows dependency belongs there. A regional add-on
would need its own evidence. For June, replace the second selection with the community
translation. Its name supplies neither a language code nor a game version. Leave both open.

## How far the replacement goes

This is a comparison within one disclosed base release. The directory filters the
current release page. The package list can advance independently and bring a second
choice back from a later page. A failed read hides old rows. Retry the same page
before comparing again. Rechecking a missing dependency cannot promote a similarly
named package. The [reader contract](../../../apps/web/src/features/catalogue/game-reader/README.md#packages-for-one-release)
bounds the selection and return.

A package language does not change the release’s own languages. There is no cross-store
build inspection, automatic version judgement, completeness or translation-method
inference. Use the linked package for further requirements. A source link gives the
reader a place to verify a claim, with no guarantee that the source still agrees.
Personal progress stays in Library.

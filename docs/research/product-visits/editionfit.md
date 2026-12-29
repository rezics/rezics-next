# Which citation supports the second translation?

[Current contract](../../capabilities/catalogue/games.md#choose-a-release-for-a-language-or-patch)

**Start with the exact base release. Compare the cited game requirement, then check the
specific language on each contender.** Use this to narrow a shortlist. A publisher remains
the better source for the scope of a translation and the build a reader actually has.

## The return that lost the comparison

In the [fictional Web catalogue](../../../apps/web/src/stories/subjects/visual-novels/visual-novel.stories.tsx),
June’s Windows release of *The Ferryman’s Letters* lists English and game version 1.0.
Compare the Traditional Chinese pack with the bilingual reader. In the earlier
[release choice](editioncheck.md), the bilingual column grouped both languages in one row.
Opening Sources exposed six links, several with the same host. After visiting the second
title, the return brought that title to the front and closed both source lists on desktop
and phone. Remembering the column or host could lead to the wrong citation.

| June contender | What the current comparison establishes |
| --- | --- |
| Traditional Chinese pack 3.1 | Published game version 1.0 meets the cited requirement `1.0`. The 3.1 label belongs to the package. |
| Bilingual reader 2.0 | Both packages cite Traditional Chinese. Only this one also lists English. June 1.0 falls outside `>=1.1`. The separate runtime requirement of 4.0 is another question. |
| Community translation | The title hints at a translation. Neither a language nor a version constraint is disclosed. Keep both unknown. |

Choose **Traditional Chinese** in the bilingual column to inspect both citations, then
**English** for just that claim. Follow either title and return to the source. The reader
can resume at the same language even if the packages change places or stack on a phone.
A changed statement revision or withdrawn citation calls for a fresh choice. A different
claim on the same host cannot stand in for it.

**Reverse the decision.** August Windows 1.2 looks better for `>=1.1`. The bilingual
package still requires June. August lists Traditional Chinese directly, as does the
Switch cartridge. Check those listings before looking for a patch. A package that now
names August must leave the June comparison unconfirmed.

## What can travel between catalogues

- [VNDB Kana release fields](https://api.vndb.org/kana#post-release) distinguish language,
  platform and patch status. Translation method can vary by language, and release coverage
  by linked novel. That specialist model answers questions a single package language
  cannot. REZICS compares exact language tags with public citations and leaves the
  platform on the base release.
- [Steamworks localization](https://partner.steamgames.com/doc/store/localization)
  distinguishes interface, subtitles and audio. Publishers can separate language content
  into depots. [DLC documentation](https://partner.steamgames.com/doc/store/application/dlc)
  describes individual app IDs and association with a base product. A matching language
  and title alone cannot identify a prerequisite or the translated portions.
- The Web [package plan](../../../apps/web/src/features/pages/package-plan.tsx) can take
  a reader’s account of what is present. Here the only version input is the cited public
  release. The [distribution solver](../../../packages/distribution/SOLVER.md#selection-rules)
  supports one external requirement in isolation. Its
  [version rules](../../../packages/distribution/src/versions.ts) use npm’s
  [node-semver v7.8.6 range implementation](https://github.com/npm/node-semver/blob/v7.8.6/classes/range.js)
  ([ISC](https://github.com/npm/node-semver/blob/v7.8.6/LICENSE)).
  A [partial range](https://github.com/npm/node-semver/blob/v7.8.6/README.md#x-ranges-12x-1x-12-)
  such as `1.2` can include `1.2.3`. REZICS interprets `=1.2` as normalized equality.
  Showing the literal alongside the result lets the reader see which question was asked.

These are documentation and source observations. The comparison uses synthetic metadata
and makes no publisher request. The [game reader](../../../apps/web/src/features/catalogue/game-reader/README.md#packages-for-one-release)
rechecks up to two inverse pages and two package records. Inspecting a value needs no
extra read. It cannot establish a working installation, translation quality or source
availability on the public internet. Tracking stays in Library.

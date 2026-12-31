# Can one game be both a visual novel and an RPG?

[Current contract](../../capabilities/catalogue/games.md#identify-a-game-or-an-application)

[Bandai Namco describes Digimon Survive](https://www.bandainamcoent.com/games/digimon-survive)
as a visual novel and a tactical RPG. [IGDB lists several genres](https://www.igdb.com/games/digimon-survive)
on one work. A reader might disagree with one classification and still recognize the game,
its developer and their own save. Giving each genre an identity for the game would split
the rating and the save's destination. A single genre field would force the contributor
to discard evidence. A separate selection per genre lets either claim change independently.

## Follow one identifier across catalogues

[Bangumi 3154](https://bgm.tv/subject/3154) identifies the 2009 game *Steins;Gate*
and links to both [VNDB v2002](https://vndb.org/v2002) and a
[Steam listing](https://store.steampowered.com/app/412830/STEINSGATE/).
The paired game identifiers are evidence for a review. The Steam item has a store
and distribution context. The television adaptation can have a similar title and
its own audience. A name match alone cannot tell these cases apart.

Even a source category can span several kinds of records.
[Bangumi's platform list](https://github.com/bangumi/common/blob/2ee87b9995353f77cf02e390e8635bf97dbc1fa2/subject_platforms.yml)
includes games, software, additional content and tabletop titles under the same major grouping.
Keep the original category for review. An unresolved category should never turn into a guess based on popularity.

## Decide what gets a second page

- [Schema.org](https://schema.org/VideoGame) gives video games both game and application ancestry.
  That supports a broad software search. An [independently published editor](https://store.steampowered.com/app/1946160/)
  can have its own versions, licence and installation requirements even if it depends on a game.
- [VNDB releases](https://api.vndb.org/kana#post-release) can relate to several works.
  The contribution of one game to a compilation can be partial. Preserve the qualification
  on that link. A list of supported languages cannot establish a release for every platform.
- [Steamworks](https://partner.steamgames.com/doc/store/application) distinguishes application,
  package and build. [WinGet manifests](https://learn.microsoft.com/en-us/windows/package-manager/package/manifest)
  associate multiple installers with a version. A second architecture or a fresh upload can change
  the bytes without identifying a different work.

A specialist reader, a community, a storefront ID and a progress unit can vary independently.
Revisit the catalogue boundary when two independently citable objects have different
lifecycles even after stripping away these choices.

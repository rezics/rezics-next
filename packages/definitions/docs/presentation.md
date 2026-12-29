# Present a Type or field

A translator credit can have a French label, describe a Japanese edition and
specify an English translation. The display language, the edition language and
the credit’s qualifier answer different questions. Read the
[statement on the right record](../README.md#bundled-catalogue) before changing a label.

| Contributor question | Decision |
| --- | --- |
| Which translation should a reader see? | [Select a label](#semantic-language-selection) |
| What belongs on a result card? | [Set list hints and cover frames](#type-list-presentation) |
| How do I describe this Type? | [Author the label and explanation](#type-interface-words-and-descriptions) and check [usage evidence](#usage-evidence) |
| Which class belongs in JSON-LD? | [Declare the Schema.org class](#schemaorg-subject-types) |
| Which URL segment should the page use? | [Build a slug](#url-slug) |

## Semantic language selection

`schema:inLanguage` is the BCP 47 language tag of the resource. The catalogue stores
the canonical case of the subtags it uses, with a lowercase language, an optional
title-case script, and an optional region. Its pattern is
`^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$`. `ja`, `zh-Hant`,
`pt-BR` and `es-419` match. Writers produce that spelling with
`Intl.getCanonicalLocales`.

For explicit preferences, import `canonicalLanguageKey` and `parseLanguagePreferences`
from `@rezics/definitions/language`. Keys follow Intl canonical BCP 47 spelling and
are at most 63 ASCII characters long. At exact storage and wire boundaries compare
the canonical result with the input.

- An array or comma-separated string must contain unique canonical keys, at most
  16 and at most 1,023 UTF-8 bytes in comma-separated form.
- Absence and an empty array mean no preferences. An explicit empty string,
  whitespace, aliases, duplicates and excess input return `null`. Never trim,
  deduplicate or truncate an explicit preference.

HTTP quality ranges have a separate tolerant policy. The root and browser entries
export the same pure [language selection functions](../src/language.ts).
`languageRanges` and `chooseLabel` order valid ranges by quality, cap preferences at
16, truncate ranges under RFC 4647 and maximize likely scripts. Then they try the
original language, English and a deterministic sorted fallback. `chooseLabel` returns
both the label and its actual stored language tag. These functions perform no I/O.

## Type list presentation

Use [Collection presentation and editor](../../../docs/capabilities/library/collection-presentation.md)
for runtime behavior. The definition only suggests a frame and an ordered list
of facts. A list cannot assert a new fact, change membership or grant access to
a private field.

`TypeDefinition.listPresentation?: { imageAspect: 'portrait' | 'landscape' | 'square'; keyFacts: string[] }`
is a closed inert object. Frames mean 5:7, 16:9 and 1:1 respectively. `keyFacts` preserves author order,
contains 0–4 unique effective property CURIEs, and admits only Search Fact projections of
`wikibase-item`, `time`, `quantity`, or a `string` with an admitted pattern. Documents, media, free text,
external IDs, executable formatters, JSON paths and private Library fields cannot supply these hints.
Localized property/value labels and unit metadata retain their existing meaning in all eight locales.

Author exactly that object as `classes.<name>.annotations.list_presentation`, including on abstract bases.
The nearest explicit declaration replaces the whole object. `keyFacts: []` clears inherited facts.
Compilation emits the effective object on each applicable Type. Unknown fields, missing members, invalid
frames, nonarrays, duplicates, over-four lists and unknown, out-of-Type or unrepresentable properties fail
with source pointers. Release validation enforces the same closure and references with release pointers.
Only this custom object and the existing library mapping are removed before ordinary LinkML induction.
All other annotations and LinkML validation remain intact. Older releases may omit hints entirely.

Set `annotations.cover_ratio` to `W:H` with positive integer sides from 1 to 64.
A Type uses its own ratio or the nearest annotated base’s ratio. An absent ratio
allows a consumer default. Bundled Types use portrait 5:7 for covers and lists except
`rezics:VideoWork`, which uses landscape 16:9. Its catalogue cover is an independently
disclosed image. Never infer access to a playback poster from a Type or list hint.

A multivalued `schema:image` accepts optional role, aspect ratio, focal point and zoom qualifiers.
Each statement can describe one crop of a shared file, including several choices for a single role. See
[Subject artwork and frame selection](../../../services/kernel/src/semantic/docs/subject-reading.md#subject-artwork-and-frame-selection)
for selection, disclosure and the conditions for reusing a media reference.

The bundled list hints keep the following order.

| Type | Key facts |
| --- | --- |
| Book | Author, publication date, word count |
| Movie | Director, publication date, duration |
| VideoWork | Author, duration, publication date |
| Recipe | Cooking time, suitable diet |
| MusicAlbum | Publication date, genre |
| MusicRelease | Publication date, distribution format |
| MusicRecording | Duration, publication date |
| MusicComposition | Composer, publication date |
| Chapter | Author, language |
| GameServer | Game, server region, game version, server address |

### List presentation cost

Memoized inheritance emits at most one object per hinted Type and checks up to
four property references for it. Work is linear in admitted catalogue bytes,
Types and properties. The 4 MiB release limit, construction bounds, ETags and
publication permissions remain in force. No extra SQL or request path is needed.
[Presentation tests](../test/type-list-presentation.test.ts) and
[expansion controls](../test/type-list-presentation-expansion.test.ts) exercise
10/100 manifests, inheritance, clearing, invalid references, immutable pins,
source exclusion, historical archives and recording parity.

## Type interface words and descriptions

Write a short label that applies to every admitted Subject. Select terminology from
the native definition even when an external class is broader.

- `schema:TVSeries` here means animated television series. Use `TV 动画`, `TV 動畫`
  and `TVアニメ`. The Chinese labels separate the Latin abbreviation with a space.
- Book editions and software releases share the neutral Chinese label `版本`.
  Their Type identities and properties distinguish them.
- Manga labels carry no Japanese-origin restriction. General series labels include
  nonfiction and different media, without implying a finite multipart work.
- Game add-ons cover independently referable DLC and expansions. Use broad store
  terms including `add-on`, `追加内容` and `追加コンテンツ`. The catalogue determines
  which add-ons have an independent work identity.

Create each locale file under [presentation](../presentation) in the group of the
schema defining the term. The filename key is a BCP 47 tag or `<group>/<tag>`,
where group matches `^[a-z][a-z0-9-]{0,63}$`. Use only `types`, `properties`,
`inverseProperties`, `typeDescriptions` and `propertyDescriptions` maps keyed by
release CURIE. Put inverse labels with the property’s defining schema. Files with
the same tag merge. Reject unknown terms, unexpected keys and duplicate entries
for the same term, map and tag.

- Labels are nonempty with at most 256 characters. Every emitted Type and property
  needs an English label. Other locales may be partial.
- Descriptions have 1–1,500 Unicode code points. They compile to
  `types[curie].descriptions[locale]` and `properties[curie].descriptions[locale]`.
  Descriptions are optional, including English. Historical releases remain valid.
- Review all eight interface locales (`en`, `de`, `es`, `fr`, `ja`, `ko`, `zh-Hans`
  and `zh-Hant`). In release 1.0.37, 62 of 64 Types and 230 of 320 properties have
  descriptions in all eight. Consumers must tolerate missing descriptions.

Explain the record’s scope and accepted values. Distinguish a work from an edition,
a publication from an episode and a character from its performer. Explain when a
summary is a document and a classification or role is a Concept. Cooking time uses
whole minutes, running time uses seconds and servings are unitless. Give an ISBN-13
with optional hyphens or an 8-, 12-, 13- or 14-digit GTIN without a page URL.
Keep source-record revisions separate from edition names. Classes and slots
remain authoritative for meaning, attribution and disclosure.

### Read Type and field guidance cost

The guide reads bounded immutable description maps and constraints from the same
release. No extra request, table or permission decision is needed. Check
[description coverage](../test/type-descriptions.test.ts) and
[mounted guide reads](../../../services/kernel/test/semantic/definition-guide-meanings.test.ts)
for localization, recording parity and historical pins through publication,
activation and bootstrap. [Regenerate the release and both recordings](../README.md#change-and-verify-a-definition)
together. The two named recordings use the bundled release without a running stack.

## Schema.org subject types

Choose the narrowest Schema.org class true of the entire Type. The
[Schema.org mapping report](../../../docs/research/index/web-types.md)
records the initial choices and reasons. Set `annotations.schema_org_type` explicitly
to `https://schema.org/` followed by a single term of ASCII letters, digits,
underscores or hyphens, including terms starting with a digit such as `3DModel`.
The compiler copies this value into `schemaOrgType` without a network request.
It rejects other origins, queries, fragments, extra path segments and nonstrings.

Omit the field on Types without an annotation. It does not inherit, imply ontology
equivalence, change native identity or follow automatically from a class name,
Wikidata ID or mapping. [Web JSON-LD](../../../docs/capabilities/search/seo.md#structured-data) tries
`schemaOrgType`, then the existing `schema:` mapping, then `Thing`.

The [released bundle](../release/rezics.json) groups the following Types by class.
Book work and edition both use Book. Fictional characters and food use Thing.
The instrument Type `wd:Q34379` has no explicit class.

| Released Type | Explicit Schema.org class |
| --- | --- |
| `schema:AdministrativeArea` | `https://schema.org/AdministrativeArea` |
| `bf:Instance`, `schema:Book` | `https://schema.org/Book` |
| `schema:BookSeries` | `https://schema.org/BookSeries` |
| `schema:Chapter` | `https://schema.org/Chapter` |
| `schema:City` | `https://schema.org/City` |
| `schema:ComicSeries` | `https://schema.org/ComicSeries` |
| `schema:Country` | `https://schema.org/Country` |
| `rezics:AnimeRelease`, `rezics:AssetVersion`, `rezics:CreativeAsset`, `rezics:Package`, `rezics:PackageRelease` | `https://schema.org/CreativeWork` |
| `wd:Q2620972`, `wd:Q209163`, `wd:Q20631656`, `rezics:DocumentWork`, `rezics:GameBundle` | `https://schema.org/CreativeWork` |
| `rezics:GameEdition`, `rezics:GameEnding`, `rezics:GameLevel`, `rezics:GameQuest`, `rezics:GameRoute` | `https://schema.org/CreativeWork` |
| `rezics:Performance`, `rezics:RecipeStep`, `rezics:Scene`, `rezics:SoftwareComponent` | `https://schema.org/CreativeWork` |
| `wd:Q7725310` | `https://schema.org/CreativeWorkSeries` |
| `skos:Concept` | `https://schema.org/DefinedTerm` |
| `skos:ConceptScheme` | `https://schema.org/DefinedTermSet` |
| `schema:Episode` | `https://schema.org/Episode` |
| `schema:Event` | `https://schema.org/Event` |
| `schema:GameServer` | `https://schema.org/GameServer` |
| `schema:MediaObject` | `https://schema.org/MediaObject` |
| `schema:Movie` | `https://schema.org/Movie` |
| `schema:MusicAlbum` | `https://schema.org/MusicAlbum` |
| `schema:MusicComposition` | `https://schema.org/MusicComposition` |
| `schema:MusicEvent` | `https://schema.org/MusicEvent` |
| `schema:MusicRecording` | `https://schema.org/MusicRecording` |
| `schema:MusicRelease` | `https://schema.org/MusicRelease` |
| `schema:MusicVenue` | `https://schema.org/MusicVenue` |
| `schema:Organization`, `rezics:ReleaseGroup` | `https://schema.org/Organization` |
| `schema:Person` | `https://schema.org/Person` |
| `schema:Place` | `https://schema.org/Place` |
| `schema:ProductModel` | `https://schema.org/ProductModel` |
| `schema:PublicationVolume` | `https://schema.org/PublicationVolume` |
| `schema:Quotation` | `https://schema.org/Quotation` |
| `schema:Recipe` | `https://schema.org/Recipe` |
| `rezics:Platform` | `https://schema.org/Service` |
| `schema:SoftwareApplication` | `https://schema.org/SoftwareApplication` |
| `schema:TVSeason` | `https://schema.org/TVSeason` |
| `schema:TVSeries` | `https://schema.org/TVSeries` |
| `rezics:AIModel`, `rezics:AIModelFamily`, `rezics:AIModelRelease`, `rezics:GameElement`, `rezics:Benchmark` | `https://schema.org/Thing` |
| `wd:Q95074`, `wd:Q2095`, `rezics:SoftwareRelease` | `https://schema.org/Thing` |
| `schema:VideoGame`, `wd:Q689445` | `https://schema.org/VideoGame` |
| `rezics:VideoWork` | `https://schema.org/VideoObject` |
| `wd:Q34379` | Omitted |

## URL slug

Import `slug(label)` or its identical alias `subjectSlug` from
`@rezics/definitions/slug`. Subjects and threads share this
[browser-portable helper](../src/slug.ts), which has no imports or runtime globals.

1. Normalize to NFKC and lowercase with `String.prototype.toLowerCase` independent of locale.
2. Replace each run outside Unicode letters, marks and numbers with one hyphen.
   Trim hyphens at both ends. Preserve CJK characters and marks as Unicode.
3. Limit to 60 Unicode code points. For a longer label, cut at the last hyphen
   inside those 60 points or at 60 if there is no hyphen. Trim again.
4. Use `subject` for an empty result. Leave percent encoding to the URL builder.

A slug is its own slug. [Slug checks](../test/slug.test.ts) exercise this contract.
Work is linear in the supplied label’s code points and independent of Subjects,
manifests, locale catalogues and history. No database or network call is needed.

## Pinned interface labels

[Type label tests](../test/type-labels.test.ts) pin these Chinese and Japanese
terms. The technical SKOS labels refer to classification resources.

| Type | zh-Hans | zh-Hant | ja |
| --- | --- | --- | --- |
| `schema:Episode` | 集 | 集 | エピソード |
| `schema:Movie` | 电影 | 電影 | 映画 |
| `schema:TVSeason` | 季 | 季 | シーズン |
| `schema:TVSeries` | TV 动画 | TV 動畫 | TVアニメ |
| `bf:Instance` | 版本 | 版本 | 版 |
| `schema:Book` | 书籍 | 書籍 | 書籍 |
| `wd:Q95074` | 角色 | 角色 | キャラクター |
| `skos:Concept` | 概念 | 概念 | 概念 |
| `skos:ConceptScheme` | 概念体系 | 概念體系 | 概念体系 |
| `schema:Organization` | 组织 | 組織 | 組織 |
| `schema:Person` | 人物 | 人物 | 人物 |
| `schema:GameServer` | 游戏服务器 | 遊戲伺服器 | ゲームサーバー |
| `schema:VideoGame` | 电子游戏 | 電子遊戲 | コンピュータゲーム |
| `wd:Q209163` | 追加内容 | 追加內容 | 追加コンテンツ |
| `wd:Q20631656` | 版本 | 版本 | リリース |
| `schema:PublicationVolume` | 卷 | 卷 | 巻 |
| `schema:ComicSeries` | 漫画 | 漫畫 | 漫画 |
| `schema:Recipe` | 食谱 | 食譜 | レシピ |
| `schema:BookSeries` | 丛书 | 叢書 | 叢書 |
| `wd:Q7725310` | 系列 | 系列 | シリーズ |
| `wd:Q689445` | 视觉小说 | 視覺小說 | ビジュアルノベル |
| `schema:Chapter` | 章节 | 章節 | 章 |
| `schema:MusicComposition` | 音乐作品 | 音樂作品 | 楽曲 |
| `schema:MusicAlbum` | 音乐专辑 | 音樂專輯 | アルバム |
| `schema:MusicRelease` | 音乐发行 | 音樂發行 | リリース |
| `schema:MusicRecording` | 录音 | 錄音 | 録音 |
| `schema:MediaObject` | 媒体对象 | 媒體物件 | メディアオブジェクト |
| `schema:Quotation` | 引文 | 引文 | 引用 |
| `rezics:ReleaseGroup` | 发布组 | 發佈組 | リリースグループ |

## Usage evidence

These sources document usage in each language. Choosing a label remains an
editorial decision based on the admitted Type. Review each locale independently
without relying on automatic conversion between scripts.

| Type | Locale | Interface label | Usage reference |
| --- | --- | --- | --- |
| `schema:TVSeries` | zh-Hans | TV 动画 | [Wikipedia: Digimon series, TV animation usage](https://zh.wikipedia.org/wiki/数码宝贝系列) |
| `schema:TVSeries` | zh-Hant | TV 動畫 | [Bahamut animation interface and news](https://acg.gamer.com.tw/news.php?p=anime) |
| `schema:TVSeries` | ja | TVアニメ | [Wikipedia: television anime](https://ja.wikipedia.org/wiki/テレビアニメ) |
| `schema:TVSeason` | zh-Hans | 季 | [Wikipedia: Happy Heroes season list](https://zh.wikipedia.org/wiki/开心宝贝) |
| `schema:TVSeason` | zh-Hant | 季 | [Wikipedia: Is the Order a Rabbit? animation seasons](<https://zh.wikipedia.org/wiki/請問您今天要來點兔子嗎？_(動畫)>) |
| `schema:TVSeason` | en | season | [Wikipedia: television seasons](<https://en.wikipedia.org/wiki/Season_(television)>) |
| `schema:TVSeason` | es | temporada | [Wikipedia: Temporada](<https://es.wikipedia.org/wiki/Temporada_(televisión)>) |
| `schema:TVSeason` | fr | saison | [Wikipedia: Saison](<https://fr.wikipedia.org/wiki/Saison_(télévision)>) |
| `schema:Book` | zh-Hans | 书籍 | [Bangumi book browser](https://bgm.tv/book/browser) |
| `schema:Book` | de | Buch | [Wikipedia: Buch](https://de.wikipedia.org/wiki/Buch) |
| `schema:Book` | es | libro | [Wikipedia: Libro](https://es.wikipedia.org/wiki/Libro) |
| `schema:Book` | fr | livre | [Wikipedia: Livre](<https://fr.wikipedia.org/wiki/Livre_(document)>) |
| `schema:Book` | ko | 책 | [Wikipedia: 책](https://ko.wikipedia.org/wiki/책) |
| `bf:Instance` | zh-Hans | 版本 | [Wikipedia: book versions](https://zh.wikipedia.org/wiki/版本) |
| `bf:Instance` | de | Ausgabe | [Wikipedia: Ausgabe of a work](https://de.wikipedia.org/wiki/Ausgabe) |
| `bf:Instance` | es | edición | [Wikipedia: Edición de libros](https://es.wikipedia.org/wiki/Edición_de_libros) |
| `bf:Instance` | fr | édition | [Wikipedia: Édition](<https://fr.wikipedia.org/wiki/Édition_(activité)>) |
| `schema:Person` | zh-Hans | 人物 | [Bangumi people navigation](https://bgm.tv/character) |
| `schema:Person` | de | Person | [Wikipedia: Person](https://de.wikipedia.org/wiki/Person) |
| `schema:Person` | es | persona | [Wikipedia: Persona](https://es.wikipedia.org/wiki/Persona) |
| `schema:Person` | fr | personne | [Wikipedia: Personne](https://fr.wikipedia.org/wiki/Personne) |
| `wd:Q95074` | zh-Hans | 角色 | [Wikipedia: 角色](https://zh.wikipedia.org/wiki/角色) |
| `wd:Q95074` | zh-Hant | 角色 | [Wikipedia: 角色](https://zh.wikipedia.org/wiki/角色) |
| `wd:Q95074` | ja | キャラクター | [Wikipedia: キャラクター](https://ja.wikipedia.org/wiki/キャラクター) |
| `wd:Q95074` | de | Figur | [Wikipedia: Figur in fiction](<https://de.wikipedia.org/wiki/Figur_(Fiktion)>) |
| `wd:Q95074` | fr | personnage | [Wikipedia: Personnage de fiction](https://fr.wikipedia.org/wiki/Personnage_de_fiction) |
| `wd:Q95074` | ko | 캐릭터 | [Wikipedia: character terminology](https://ko.wikipedia.org/wiki/캐릭터) |
| `schema:ComicSeries` | zh-Hans | 漫画 | [Wikipedia: 漫畫](https://zh.wikipedia.org/wiki/漫畫) |
| `schema:ComicSeries` | zh-Hant | 漫畫 | [Wikipedia: 漫畫](https://zh.wikipedia.org/wiki/漫畫) |
| `schema:ComicSeries` | ja | 漫画 | [Wikipedia: 漫画](https://ja.wikipedia.org/wiki/漫画) |
| `schema:ComicSeries` | ko | 만화 | [Wikipedia: 만화](https://ko.wikipedia.org/wiki/만화) |
| `wd:Q7725310` | zh-Hans | 系列 | [Wikipedia: series of works](https://zh.wikipedia.org/wiki/系列) |
| `wd:Q7725310` | zh-Hant | 系列 | [Wikipedia: series of works](https://zh.wikipedia.org/wiki/系列) |
| `wd:Q7725310` | en | series | [Wikipedia: Series fiction](https://en.wikipedia.org/wiki/Series_fiction) |
| `wd:Q7725310` | de | Reihe | [Wikipedia: Reihe, publication uses](https://de.wikipedia.org/wiki/Reihe) |
| `wd:Q7725310` | es | serie | [Wikipedia: Serie, cultural uses](https://es.wikipedia.org/wiki/Serie) |
| `wd:Q7725310` | fr | série | [Wikipedia: Série, works in different media](https://fr.wikipedia.org/wiki/Série) |
| `wd:Q20631656` | zh-Hans | 版本 | [Wikipedia: software and other versions](https://zh.wikipedia.org/wiki/版本) |
| `wd:Q20631656` | zh-Hant | 版本 | [Wikipedia: software and other versions](https://zh.wikipedia.org/wiki/版本) |
| `wd:Q20631656` | en | release | [GitHub: releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) |
| `wd:Q20631656` | de | Release | [GitHub: Releases](https://docs.github.com/de/repositories/releasing-projects-on-github/about-releases) |
| `wd:Q20631656` | es | versión | [GitHub: version details](https://docs.github.com/es/repositories/releasing-projects-on-github/about-releases) |
| `wd:Q20631656` | fr | version | [GitHub: versions](https://docs.github.com/fr/repositories/releasing-projects-on-github/about-releases) |
| `wd:Q20631656` | ja | リリース | [GitHub: リリース](https://docs.github.com/ja/repositories/releasing-projects-on-github/about-releases) |
| `wd:Q20631656` | ko | 릴리스 | [GitHub: 릴리스](https://docs.github.com/ko/repositories/releasing-projects-on-github/about-releases) |
| `wd:Q209163` | zh-Hans | 追加内容 | [PlayStation: add-on types](https://www.playstation.com/zh-hans-cn/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | zh-Hant | 追加內容 | [PlayStation: add-on types](https://www.playstation.com/zh-hant-hk/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | en | add-on | [PlayStation: add-on types](https://www.playstation.com/en-us/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | de | Add-on | [PlayStation: Add-on types](https://www.playstation.com/de-de/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | es | complemento | [PlayStation: complementos](https://www.playstation.com/es-es/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | fr | extension | [PlayStation: extensions](https://www.playstation.com/fr-fr/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | ja | 追加コンテンツ | [PlayStation: add-on types](https://www.playstation.com/ja-jp/support/games/add-on-dlc-in-game-currency-support/) |
| `wd:Q209163` | ko | 추가 콘텐츠 | [PlayStation: add-on types](https://www.playstation.com/ko-kr/support/games/add-on-dlc-in-game-currency-support/) |

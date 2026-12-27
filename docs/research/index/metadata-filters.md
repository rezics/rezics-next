# When a source field can support a catalogue filter

[Current contract](../../../specs/fixtures/imports/bangumi/PUBLIC-METADATA.md)

A field name is only the first clue. Check the meaning of the selected value, its unit, and the entity it describes. The [Bangumi fixture](../../../specs/fixtures/imports/bangumi/PUBLIC-METADATA.md) is one concrete example.

## Bangumi: published metadata versus converter support

Pinned server evidence, using paths relative to the reused clone:

- [`openapi/components/subject_v0.yaml`](https://github.com/bangumi/server/blob/1997713eafc51487cbea705b37011442f35539fa/openapi/components/subject_v0.yaml) declares required `meta_tags` as strings maintained by wiki editors; ordinary `tags` have a separate shape.
- [`web/handler/subject/get.go`](https://github.com/bangumi/server/blob/1997713eafc51487cbea705b37011442f35539fa/web/handler/subject/get.go) obtains subject metadata tags separately and applies access/NSFW handling. Public availability does not authorize bypassing withheld subjects.
- [`web/res/subject.go`](https://github.com/bangumi/server/blob/1997713eafc51487cbea705b37011442f35539fa/web/res/subject.go) projects metadata tags into `MetaTags`; popularity `Tags` remain separate.
- `internal/tag/domain.go` distinguishes metadata tag category 3 from ordinary subject category 0; `internal/tag/mysql_repo.go` reads source-owned metadata separately from users' collection tags.
- [`cmd/archive/main.go`](https://github.com/bangumi/server/blob/1997713eafc51487cbea705b37011442f35539fa/cmd/archive/main.go) serializes `meta_tags` from the source metadata field. This establishes an archive producer, not the contents of every historical record.
- [`openapi/components/subject_cat_book.yaml`](https://github.com/bangumi/server/blob/1997713eafc51487cbea705b37011442f35539fa/openapi/components/subject_cat_book.yaml) and `pkg/vars/platform.go.json` distinguish comic, novel and illustration. Novel is not an explicit light-novel classification.

Two small unauthenticated public API observations are sufficient to verify shape:

```json
{ "id": 3567, "type": 1, "name": "とある魔術の禁書目録 (9)", "platform": "小说", "meta_tags": [] }
```

Source: [subject 3567](https://api.bgm.tv/v0/subjects/3567), observed 2026-10-28.
The empty array proves neither absence of harem nor a negative light-novel judgement.
The title's reputation is not a substitute for an explicit source classification.

```json
{ "id": 1625, "type": 2, "name": "カイバ", "platform": "TV", "meta_tags": ["科幻", "TV", "日本", "原创"] }
```

Source: [subject 1625](https://api.bgm.tv/v0/subjects/1625), observed 2026-10-28.
This is an anime example of a populated string array, not a Book/light-novel example.

The current public Book tag catalogue lists 后宫 under theme and 小说 under category.
It does not list 轻小说 as a public category. The ordinary public popularity page for
[a light-novel tag](https://bgm.tv/book/tag/%E8%BD%BB%E5%B0%8F%E8%AF%B4) is not the
editor-maintained classification. A private or public personal Collection tag remains
a personal assertion. Votes, tag popularity, arbitrary infobox strings, generic novel
platform and user-account data must not be promoted into reviewed catalogue Concepts.
No private collection/account was fetched for this review.

The [pinned Book projection](../../../specs/fixtures/imports/bangumi/PUBLIC-METADATA.md)
records the exact editor-maintained array on a real Book row. It contains both `后宫` and `漫画`.
A filter for the first member has a positive source example. A filter requiring both that member
and a light-novel classification still needs separate evidence for the publication form.

A useful control is the same string in ordinary user tags with no matching metadata tag.
The spelling matches, but the evidence does not. Preserve the source field, member, subject and
revision when evaluating a conversion. Check the resulting Concept ID and the admitted indexed
statement separately. The archive alone cannot tell us which claims are searchable.

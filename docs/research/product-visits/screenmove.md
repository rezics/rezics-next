# Can I move the night I saw a particular cut?

[Current contract](../../capabilities/library/consumption-diary.md#film-journal)

**Use History to bring over selected screenings you can identify. Keep the Letterboxd
export for the rest.** A viewer can recover the private date of a second screening in
REZICS and correct that occurrence independently. Someone moving a decade of reviews,
ratings and social activity still needs the original service or archive. Even a perfect
title match would leave the audience and meaning of that writing unresolved.

## What the export can establish

I followed the public [Letterboxd usage guide](https://support.letterboxd.com/hc/en-us/articles/15178763117967-How-should-I-use-Letterboxd)
to its [watched versus logged explanation](https://support.letterboxd.com/hc/en-us/articles/15178778774543-What-s-the-difference-between-marking-a-film-watched-and-logging-it).
The eye records that a person has seen a title at some point. Logging can add a dated
entry to Diary and Recent Activity. The [repair guide](https://support.letterboxd.com/hc/en-us/articles/15178773269263-I-ve-been-marking-films-watched-instead-of-logging-them-to-my-Diary-How-can-I-fix-this)
suggests using exported activity dates to backfill entries with a review step. That is a
choice for someone who marked films immediately. I could read Help without an account.
The main import page presented a challenge. I did not run an account export or import.

A [public diary table](https://bpb-ap-se2.wpmucdn.com/mediafactory.org.au/dist/d/2696/files/2024/09/Letterboxd-diary.pdf#page=1)
shows why the distinction matters. One row has 2022-09-09 under `Date` and 2020-11-24
under `Watched Date`. Substituting one for the other would move that viewing to another
year. The table and a [sample file](https://github.com/osteotek/obsidian-letterboxd-sync/blob/ca7028688e4c3544bd442dea2fa30aa342a94883/sample-letterboxd.csv)
agree on eight headings. This is evidence for an observed layout, without a guarantee
about future exports.

| Export evidence | Decision in Library |
| --- | --- |
| Name and Year | Offer a deliberate title search. Compare indexed release years and keep distinct work references through confirmation. |
| Letterboxd URI | Use a short entry reference to recognize a repeated row. An address like the sample’s full film page identifies no particular trip to the cinema. Leave that row for manual entry. Never fetch the address. |
| Date and Watched Date | Show the log date separately. Propose only the viewing date. The viewer can correct it, keep a year or month, or leave it unknown. |
| Rewatch | Show the positive flag. It gives neither a count nor the date of a first viewing. A blank flag leaves both questions open. |
| Rating and Tags | Leave them in the source. A tag can name a companion. A score says nothing about consent to a public vote. Neither field establishes a cut or running time. |

## Two ways other importers handle ambiguity

I read source at the linked revisions, without running either application.

* The Obsidian Letterboxd Sync [parser](https://github.com/osteotek/obsidian-letterboxd-sync/blob/ca7028688e4c3544bd442dea2fa30aa342a94883/src/csvParser.ts#L66-L113)
  ([MIT](https://github.com/osteotek/obsidian-letterboxd-sync/blob/ca7028688e4c3544bd442dea2fa30aa342a94883/LICENSE))
  maps columns by heading and retains both dates. It also accepts a watched list or
  watchlist and splits physical lines before reading fields. Mapping headings is useful
  here. Accepting a plan as a screening or splitting a quoted multi-line tag into two
  records could create an occurrence that never happened.
* Blockbuster’s [import action](https://github.com/shadesdude66/Blockbuster/blob/fee83ac36bedc130343371bba076bd68d86a0beb/README.md#L203-L213)
  leads to [normalization](https://github.com/shadesdude66/Blockbuster/blob/fee83ac36bedc130343371bba076bd68d86a0beb/blockbuster/import_export.py#L89-L124)
  and a [duplicate branch](https://github.com/shadesdude66/Blockbuster/blob/fee83ac36bedc130343371bba076bd68d86a0beb/blockbuster/import_export.py#L184-L216).
  It falls back to the activity date, rescales stars and can append a rewatch by title
  and year. That keeps a title list compact. A second viewing without the flag can be
  skipped, while replaying a flagged row can log it again. Neither title nor year
  distinguishes cuts. I found no license in the inspected README or at the root
  LICENSE path and used the behavior only.

## A second row that changes the answer

Suppose two rows for *Brazil* (1985) both say 29 February 2020. The first names a
rewatch. The second has no flag. A third row repeats the first link. The
[Criterion edition](https://www.criterion.com/films/211-brazil) includes two cuts.
A person may have seen both on the same day. Starting from a
[planned film](watchlist.md) or assigning the longest available runtime would not
recover that fact.

In **Library → Activity → History → Import Letterboxd**, choose the extracted
`diary.csv`. Compare the first two rows and check the dates of earlier sessions.
Choose the indexed work and a known version, then review the private change.
A missing reply after a date save leaves that screening unresolved. Retry it and
open the returned session or return to the rows. Only a separate decision can add
the other cut. The repeated link offers no second save. A namesake from a different
year has its own history.

**Reverse the recommendation** if the two distinct links came from logging the
same ticket twice. Only the viewer can establish that. Keep one verified occurrence
and skip the other. If there is no evidence for the work or version, postpone the
transfer or omit the version. A permanent cross-service deduplication guarantee
would require a retained mapping and decisions about changed links, corrections
and erasure. The [private journal](../../capabilities/library/occurrence-reflections.md)
can preserve the viewer’s date without taking on that responsibility.

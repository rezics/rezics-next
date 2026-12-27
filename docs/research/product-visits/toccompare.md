# Can I tell whether a translation left out a chapter?

[Current contract](../../../apps/web/src/features/catalogue/README.md#comparing-edition-contents)

**Use Compare to choose between two indexed editions. Keep the publisher’s contents or
a verified copy for claims about omissions.** A matching record can establish where the
catalogue places a chapter. Even reaching the end of both catalogues cannot establish
everything printed in either book.

## Try it on two copies of Alice

I read the indexed public Book Details and edition lists on Open Library. Both records
identify the work as OL138052W. The browser asked for verification, so these observations
cover the indexed pages. I did not follow a scan link or borrow a copy.

| Evidence on the edition | [Gregg, 1919](https://openlibrary.org/books/OL7126117M/Alice_in_Wonderland) | [University of California Press, 1982](https://openlibrary.org/books/OL3505113M/Lewis_Carroll%27s_Alice%27s_Adventures_in_Wonderland) |
| --- | --- | --- |
| Edition ID | OL7126117M | OL3505113M |
| Recorded page count | 154 | 146 |
| Before the opening chapter | One poem | Six entries including prefaces and greetings |
| Opening chapter | Page 3 | Page 37, with a chapter number |
| Final numbered story chapter in the second listing | Corresponding title on page 143 | Page 124, followed by editorial material |

The edition with fewer recorded pages lists **more** supporting material. The last
acknowledgments even start on page 147 in the 146-page record. A page count, an ordinal
or an exact heading comparison could each mislead the buyer. The two listings suggest
correspondences. I did not verify that any two texts or translations are identical.

## How the result gets there

- **Find the edition.** Open Library’s [Search API](https://openlibrary.org/dev/docs/api/search#getting-edition-information)
  describes work results and the preferred matching edition. A language constraint can
  change that edition. For comparing translators, keep the precise edition on both
  sides through selection and replacement.
- **Read the ordered evidence.** At Open Library revision
  [3300bf0](https://github.com/internetarchive/openlibrary/tree/3300bf0fdbadd7957c3dfdc803031664c761171c)
  ([AGPL v3](https://github.com/internetarchive/openlibrary/blob/3300bf0fdbadd7957c3dfdc803031664c761171c/LICENSE)),
  the [edition template](https://github.com/internetarchive/openlibrary/blob/3300bf0fdbadd7957c3dfdc803031664c761171c/openlibrary/templates/type/edition/view.html#L293-L301)
  renders the selected edition’s contents when it has more than one entry. A missing section
  could therefore hide a single entry. Keep even one disclosed placement in REZICS.
- **Follow a location.** The [contents macro](https://github.com/internetarchive/openlibrary/blob/3300bf0fdbadd7957c3dfdc803031664c761171c/openlibrary/macros/TableOfContents.html#L4-L35)
  indents levels, allows subtitles and bylines, and links an Archive item with a numeric
  page to its scan. An entry without that link still conveys structure. These are source
  observations, independent of the revision serving the indexed pages.

## Where the replacement works

Start with two ISBNs or exact edition links in [Compare](../../products/knowledge/analytics.md#compare-two-entries).
Check binding, language and translator together in Details. A shared translator can disappear
under Different values. Select the translator field in Requirements to keep it visible.
The standalone pair can span two search results or different works. A shared title supplies
no assurance that the buyer chose the same work.

[Chapters](../../../apps/web/src/features/catalogue/subject-comparison/edition-panels.tsx)
keeps each credit over its own column. On desktop read across a chapter to its positions.
On a phone the chapter name sits above the pair. Switch to Contents order to read each
sequence independently. A translation or reordering cannot be recovered reliably by
matching strings. The [directory](../../../apps/web/src/features/catalogue/literary-reader/edition-chapters.tsx)
groups disclosed Chapter IDs, preserves repeated placements and keeps independent records
with the same name separate. A differently catalogued translation can remain unmatched.
Use the placement source when available. A position leads to the Chapter record, with
the exact edition entry for return. Browser Back reopens the comparison on a fresh read.
The ordinary Details export describes its selected facts, separate from this directory.

**Try to reverse the decision.** In the local [Lantern Ships fixture](../../../apps/web/src/stories/catalogue/work-relationships/subject-comparison.stories.tsx)
suppose the expanded edition has the preferred translator, but the buyer requires the
first entry of the shorter edition. Eight entries into the expanded edition the row has
no match. Show more brings the ninth placement into that row, at printed position 8.
A buyer who rejected that translation after the first page would choose differently.
There are also two placements of one essay and two independent afterwords. Counting
titles loses both distinctions.

If a buyer must verify the actual wording, a chapter byline, an unindexed foreword or a
scan page, return to a source that supplies it. A gap can also reflect restricted data,
a failed read or an expired cursor. The comparison never transfers reading rights.

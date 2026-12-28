# Which translation can I read here?

[Current contract](../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions)

A reader looking for the Japanese *Atlas of Borrowed Days* has a paperback in progress.
The Web serial and first printing have the same title. The chapter 帰港 opens the paperback
and closes the serial. Choosing the first copy with that chapter name would lose the passage.

## A reading decision belongs to the printing

Open Library's [edition template](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/type/work/editions.html#L17-L52)
places date, publisher, format, languages and edition name with each book
([AGPL v3](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/LICENSE)).
Its [Search API guide](https://openlibrary.org/dev/docs/api/search) describes how language and
readability influence edition ranking. A reader starting a new book could use that ranking.
This reader needs to see the exact saved edition even if a different translation ranks higher.
The public Work page requested human verification, so these observations come from the source and guide.

[Google Books Volume](https://developers.google.com/books/docs/v1/reference/volumes) separates
sale status from access, with country-dependent viewability and a user-specific access status.
A listed book could offer only a sample. In REZICS, a catalogue record, an online contents
link, an opening chapter and a readable saved passage answer different questions.

## One decision across three independent reads

In the original comparison, opening the Web serial hid the paperback's saved chapter. On a
390-pixel screen the reader also had to scroll sideways to see the third title. A single
[reading view](../../../apps/web/src/features/catalogue/literary-reader/edition-choice.tsx)
puts the printing, language, translator, ISBN and reader action together. It keeps selection
order, even when one response is slow or has no verified text. The detailed bibliography
and catalogue chapter comparison remain separate.

Each edition must still belong to this Work in the current comparison. Only an explicit
request checks the two or three selected publications. The
[reader's existing decision](../../../apps/web/src/books/reader/subject-contents-model.ts)
gives an available checkpoint priority. A reader with several publications to choose from
can open the contents. An inconclusive result offers a local retry. No chapter bodies or
extra edition pages are fetched to settle the comparison.

## Back to the same shortlist

In the [signed-in Web example](../../../apps/web/src/stories/book/works/edition-availability.stories.tsx),
I opened **Choose an edition**, filtered to Japanese and carried that filter to the next page.
I selected the first printing, Web serial and bunko edition. Retrying the first printing left
Sofia Lin’s serial ready to start and the paperback’s saved 帰港 available. The paperback had
no disclosed translator. **Continue reading** resumed its saved passage. After **Change editions**,
all three choices and the Japanese filter returned. I reopened the comparison, switched to
**Reading options** and opened 出発 in the serial.

The first attempt exposed a return problem. The Work could mount first with default preferences,
then again with the signed-in reader’s settings. The first mount consumed the handoff before the
actual spoiler setting matched. The [return check](../../../apps/web/src/features/catalogue/literary-reader/edition-filter-visit.ts)
now lets the same history entry retry that match as settings arrive. The full reader, context,
release, window and focus checks still apply. The handoff carries selection coordinates and filters.
The next reading check requests current outcomes again.

This journey used synthetic data in the routed Web interface. It does not measure live holdings,
guarantee access after navigation or predict how much of an edition is available.

# Adding a teacher’s ISBN to two editions already chosen

[Current contract](../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions)

A reader has kept the 2023 revised hardback and the 2024 illustrated one. The teacher sends
`978-4-9910001-2-6`. Is that one of them, a third printing of this book, or something else?
The useful outcome is to check the exact edition, read it when available and get back to the pair.

## How other catalogues narrow a choice

On [Hardcover’s Editions tab for The Little Prince](https://hardcover.app/books/the-little-prince/editions?sort_by=users_count&sort_direction=desc&search=9780152023980)
the ISBN search kept the parent book and edition counts visible. The one row shown for
`9780152023980` named Richard Howard as translator and distinguished the 2000 Harcourt
hardcover by date, length and language. Keeping that context makes the number useful even
when the title repeats. This visit established what a reader could see, without evidence of how
Hardcover determines membership or preserves a signed-in selection.

The [Koha search manual](https://koha-community.org/manual/24.11/en/html/searching.html)
lists an ISBN index. Open Library’s
[work search implementation](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/plugins/worksearch/schemes/works.py#L205-L218)
recognizes an unqualified number and
[normalizes explicit ISBN input](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/plugins/worksearch/schemes/works.py#L253-L258)
in revision `dc49fddb78a3cb25138922790ddd6a5dd2b5741c`
([AGPL v3](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/LICENSE)).
Its [Search API guide](https://openlibrary.org/dev/docs/api/search) describes how matching editions
can be ranked by language, readability and cover. That helps a reader asking for any readable copy.
If a class needs the pagination of a specific paperback, preferring the readable edition could send
everyone to a different printing. Keep **Reading options** separate from ISBN verification.

## What the Work can verify

The [edition picker](../../../apps/web/src/features/catalogue/literary-reader/edition-choice.tsx)
could retain earlier choices but only add from visible rows. In the two-hardback visit, twelve
rows shared a title on the first page. **Change editions** returned to those checkboxes. The
page filter could only narrow them. The Work’s linked Search starts a separate visit.

The [ISBN check](../../../apps/web/src/features/catalogue/literary-reader/edition-isbn.tsx)
uses that same Global eligibility and accepts the catalogue’s checked ISBN spellings.
One [public lookup](../../../services/kernel/src/semantic/isbn-editions.ts) supplies at most eight
candidate IDs. Only a complete response proceeds to current Edition overviews. A complete answer to
that ISBN says nothing about the size of the Work’s edition list. No adjacent pages are fetched.

Require the same reader, Global context and release, the exact `bf:Instance` and a matching
selected ISBN. The [released property](../../../packages/definitions/release/rezics.json)
`schema:exampleOfWork` is single-valued. Require one visible admitted forward statement with its
own ID pointing to this Work. Reject unresolved or suppressed evidence, conflicting statements and
contradictory counts. [Aggregate disclosure](../../../services/kernel/src/semantic/aggregate-disclosure.md)
permits sparse counts. An omitted total never establishes uniqueness. The same decision would
need a different proof if the property became multivalued.

**Keep for comparison** requests the chosen overview again. A changed release or unavailable
membership leaves the pair intact. Store only the usual Edition ID, type, statement and return
address. A visible row can supply its focus key. For any other match, keep the current Work window
without fabricating a statement focus or a cursor for a page the reader never visited.

## Returning from the third printing

I used the [routed book visit](../../../apps/web/src/stories/book/works/edition-isbn.stories.tsx)
with a keyboard at 1280 × 900 and touch emulation at 390 × 844. I reopened the picker with both hardbacks still selected,
checked the teacher’s number and chose the 2024 Web serial credited to Sofia Lin.
**Compare editions** received focus. The picker had no fourth slot. The third column exposed
**Read** and opened 出発. **Change editions** returned to the first window with three choices.
Removing the serial left both hardbacks checked.

| Second attempt with the original pair | What happened |
| --- | --- |
| `4-9910000-2-5` | Two English printings credited to Mara Chen. Both actions fit below their details on the phone. Choosing the second gave the 2019 paperback with 368 pages, alongside the two hardbacks. |
| `9784991000102` | The already selected hardback did not consume a second slot. |
| `9784991000041` | A disclosed link to a different work explained the mismatch. |
| `9784991000140` or `9784991000065` | A missing link or conflicting links left the work unverified. Neither offered an add action. |
| `9784991000034` | An incomplete lookup remained distinct from a negative result. |
| `9784991000058` | The release changed after preview. Confirmation withdrew the action and the count stayed at two. |

The visit used signed-out Web routes with synthetic catalogue and reading data. It does not establish
production holdings, publication rights or availability for another reader. For an edition without a
known ISBN, use the existing Work search or the paged list.

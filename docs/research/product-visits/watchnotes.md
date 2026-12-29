# Did I change my mind about the ending?

[Current contract](../../capabilities/library/consumption-diary.md#film-journal)

**Put my two private reactions beside the exact viewings I chose.** The same day,
film and release can describe both screenings. A film score alone cannot tell me
which time I felt torn about the ending.

## A score for the film or for that night?

[Letterboxd’s rating guidance](https://support.letterboxd.com/hc/en-us/articles/15178802067855-When-I-rate-a-film-do-all-my-ratings-for-it-change)
says older diary ratings stay attached to their entries. Rating a new entry or
editing an old one can also change the film’s default rating. Keeping the older
opinion helps here. Updating a default would make a private comparison affect a
different record.

[Movary’s tracking guide](https://docs.movary.org/user-guide/tracking-movies/#add-a-play)
describes a movie rating and review alongside separate plays. Advanced mode lets
a person attach a comment to just one play, including a second play on the same
date. In the [MIT-licensed source](https://github.com/leepeuker/movary/blob/fe188aca03954af9bd340762ec990812107195c4/LICENSE),
the [history entity](https://github.com/leepeuker/movary/blob/fe188aca03954af9bd340762ec990812107195c4/src/Domain/Movie/History/MovieHistoryEntity.php#L10-L36)
has its own optional comment. The [repository](https://github.com/leepeuker/movary/blob/fe188aca03954af9bd340762ec990812107195c4/src/Domain/Movie/History/MovieHistoryRepository.php#L15-L55)
can retrieve a play by user and play ID, while a movie and date can return several
records.

[Film Club’s project guide](https://github.com/PeramVishnuSree/Film-Club/blob/7812c75d6a07b3ef7b005447f52458438d9aebe2/README.md#L15-L19)
describes diary ratings in half stars up to five and a separate review action.
That scale would obscure a valid zero here. Preserve the journal’s own half points
out of ten and keep publishing separate. These comparisons use public documentation
and source without signed-in visits.

## Where a date stops helping

The [previous comparison](screenreturn.md) helped find a screening from another
year. In Web History I opened Brazil and chose **All completed viewings of this
film**. After selecting one date and paging to the other, I could see both recorded
starts and the linked version. I had to open one session to read my reflection.
Returning brought me to the exact row, with the other choice gone.

Keep both dates visible. For a pair, offer **Compare private reactions** above
the selected rows. Read only those two journals. Keep each score and reflection
with its session reference, recorded start, original date and version. Seeing a
private 8.5 beside a 6 is useful even if I have never rated the film publicly.
Reading a later journal revision must not silently change the date I selected.

## Following the change of mind

In the [Web story](../../../apps/web/src/stories/library/private-data/private-diary.stories.tsx)
I chose the first Director’s cut, advanced past the first 20 completed sessions and
chose the second row on the next page. Both reported 18 May 2024. The later
recording showed a two-line change of heart and 8.5. The other asked whether a
smile meant victory or surrender and scored 6. The recording times and short
session references kept the two accounts distinct.

**Refresh reactions** showed a correction made elsewhere to the second journal.
Only that note and score changed, to 6.5. Hiding the reactions removed the text.
After replacing one choice with a different release with the same label, I saw
that it had neither a score nor a reflection. I opened the other session, chose
**Edit private reaction**, reviewed and saved a revision, then returned to its
exact row. Choosing the pair again showed my saved text.

This was a local fixture visit with desktop keyboard controls and compact touch.
In a separate fixture I tried a cleared reflection, an empty string, a score of
zero, an older response and a missing journal. A changed finish appeared beside
the date originally selected. Stale or unavailable replies left no earlier reaction
on that side. I checked the links and return state for the sample text. Nothing
about a screening’s reaction was needed to address it.

## When to go elsewhere

If I only want the current film rating, these two private assessments cannot answer
that question. If a screening disappears or access changes, a similarly named
release, a public post or the other journal would all be misleading substitutes.
Open a current session for editing. The comparison itself makes no changes.

# Which screening did I mean?

[Current contract](../../capabilities/library/consumption-diary.md#film-journal)

**Let me choose two sessions of one film and read their reported finish dates together.**
If I enter my old viewings this week, the order I recorded them tells me very little
about when I saw the film. The version helps until I watch the same cut again.

## The useful unit is one play

[Letterboxd’s explanation of films and diary entries](https://support.letterboxd.com/hc/en-us/articles/15178803712527-Why-does-my-films-total-differ-from-my-diary-entries-total)
distinguishes the films seen in a year from each diary entry in that year. The first
rewatch in a new year can count toward that year’s films. Another screening in the
same year still deserves a separate diary entry. An annual film total cannot locate it.

[Movary’s tracking guide](https://docs.movary.org/user-guide/tracking-movies/#view-and-edit-history)
takes the reader from the film to its history and then to a particular play. It allows
multiple plays on one date. Date, place and order within a day can help identify one.
In the [MIT-licensed](https://github.com/leepeuker/movary/blob/fe188aca03954af9bd340762ec990812107195c4/LICENSE)
[history repository](https://github.com/leepeuker/movary/blob/fe188aca03954af9bd340762ec990812107195c4/src/Domain/Movie/History/MovieHistoryRepository.php#L33-L55),
the single-play lookup uses the user and play IDs. The movie and date lookup can
return several plays, with a separate branch for missing dates. These observations
come from public documentation and source. I did not use a live account.

## From History back to one session

In Web History I opened Brazil, then **All completed viewings of this film**.
The existing page separated the Director’s cut from Love Conquers All. It also
distinguished an absent version link from one I could not inspect. Each row showed
the start recorded by Progress. I had to leave the list to read a reported date.

History still groups only visible screenings on its current page. Progress already
has an exact film filter across periods. Selecting **Compare date** there reads
one private journal. Only the reported finish contributes a viewing date. A month
without a day stays a month. The recorded start remains alongside it so I can find
the exact record again. The comparison uses the two visible version IDs when both
are available. Identical labels alone cannot establish a shared release.

## A repeat and a lookalike

In the [constructed Web visit](../../../apps/web/src/stories/library/private-data/private-diary.stories.tsx),
I opened the first of two works titled Brazil. I selected a screening reported on
14 November 2026, advanced past the first 20 completed sessions and chose an older
screening of the same Director’s cut. I could read **2019** alongside **2026-11-14**
and see that both sessions were recorded in 2026. The first choice remained visible
as an earlier reading. Only a row on the current page offered **Open session**.
To check for a later correction, remove that selection and choose it again.

I removed the first choice, kept 2019 and chose another 2019 screening labelled
Director’s cut. The two records linked different releases. A withheld journal
offered Retry. A readable journal with no finish said that no date was reported.
Neither made a claim about a version without a visible link. The namesake Brazil
had only its own screening.

On desktop with Enter and on a narrow touch screen, **Open session** showed the
chosen 2019 journal. **Return to progress** brought back the second page with focus
on that session. **Previous** led back to the original page. Leaving the comparison
cleared its private readings. In a separate fixture visit I withdrew reading access
with a second journal request outstanding. Restoring access and releasing its reply
brought back the list without either date. These observations are limited to the
local Web fixture.

## Where this stops helping

Two sessions can share the same release, reported day and recorded start. Keep
both session references and inspect each private journal before deciding. A date
comparison cannot decide which note describes the cinema trip. If I instead need
every screening in a known year, History’s reported-year filter is a better entry.
Finding all films seen on one night by inspecting every private journal would
turn one focused comparison into an unbounded read.

# One episode file across catalogue pages

[Current contract](../../capabilities/library/episode-progress.md#save-several-episode-pages)

A viewer wants a private copy of one season before correcting a few
marks on another device. On the Web checklist I downloaded a first page
of 20 episodes, followed the next link and downloaded the last two.
Each file could be reopened. To get a single list I would have had to
join the two arrays, keep the right season identifier and catch any
repeated IDs myself. The special was already marked, the episode before
it was unmarked and two entries shared both number and title. Sorting
the files by number would lose the catalogue order.

## Where does the file end?

**Netflix** describes choosing a profile and opening its watch history.
[Its guide](https://help.netflix.com/en/node/101917) separates showing
more rows on screen from downloading the list as CSV. This is a good
choice when the whole profile is the unit of interest. Borrow the
separation of browsing and saving. Here a profile can contain many
seasons and several viewing sessions for the same parent. The file
belongs to one session's current marks and can include unmarked episodes.

**Trakt** described requesting a ZIP from account settings in its
[indexed export FAQ](https://forums.trakt.tv/t/how-do-i-export-my-data/54762).
Its [product announcement](https://forums.trakt.tv/t/trakt-product-update-summer-2026-edition/123790)
also described offering an export before removing duplicate plays or
clearing history. Those addresses now redirect to
[Trakt support](https://support.trakt.tv/). The useful cue is the chance
to make a copy before editing. A person who needs an account backup
should still use the [private archive](../../capabilities/library/export.md).
These observations concern published instructions, without signing in
or inspecting another service's private data.

**An open-source alternative.** In purarue's traktexport v0.1.10
([MIT](https://github.com/purarue/traktexport/blob/v0.1.10/LICENSE)),
[the iterator](https://github.com/purarue/traktexport/blob/v0.1.10/traktexport/export.py#L73-L95)
advances a numbered page and can stop on an empty response, a predicate
or a page limit. [Partial history](https://github.com/purarue/traktexport/blob/v0.1.10/traktexport/export.py#L141-L161)
lets someone ask for recent activity instead of the entire history.
[Combining exports](https://github.com/purarue/traktexport/blob/v0.1.10/traktexport/merge.py#L25-L34)
uses a history entry's ID. That distinction matters for repeated plays.
REZICS has one mark per canonical episode in the selected session.
The same ID belongs in the file once. Two different IDs called “4” must
both survive. An empty catalogue page with a continuation can still lead
to a disclosed entry, so the continuation governs how far we can go.

## A season that defeats a page-only check

Put two episodes called “4 · Clouds over the Planetarium” on page one
and a third on page two. Include a special and a Japanese title. With
25 known episodes on two pages, the viewer can check the 20 and 5
groups, see the total marked and save a single file. If the viewer
changes only the first and third 4, the second stays untouched.
Page two has no local tie. A reference derived from the whole file
still distinguishes the third 4 when comparing and confirming it.

There is a price for review. A second read of both pages before saving
can detect changed membership, a new mark or lost access during the
decision. It cannot freeze the catalogue. If a continuation fails,
retry the preview and require another save. Never deliver the first
20 as the requested range. The single-page action remains faster when
that is all the viewer needs. A server-owned export with a consistent
snapshot would be a better fit for a request covering every viewing
session or an unbounded catalogue.

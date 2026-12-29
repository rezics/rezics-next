# Which episode marks should travel between lists?

[Current contract](../../capabilities/library/episode-progress.md#compare-episode-marks)

A viewer returns to a season with two catalogue entries numbered 4. Both say
“Clouds over the Planetarium”. The viewer remembers a special, a different
translation of episode 2 and a third episode watched ahead of it. On the Web
checklist I could find the gap at 2, open each 4 separately and see the two
short references. On the second page I could see 21 and 22. To use a second
list I had to keep both lists open and remember which marks I meant to change.

## What can the viewer bring?

**AniList.** The [list entry](https://docs.anilist.co/reference/object/medialist)
has progress and repeat counts. [Repeating](https://docs.anilist.co/reference/enum/medialiststatus)
can describe a second pass. That is useful for a viewer who wants to update
a chapter count or record a rewatch quickly. A progress value of three fits
1, 2, 3 as well as 1, 3, special. It cannot settle which 4 to mark on this
pass. Preserve the [existing import of progress](../../capabilities/library/import-progress-adoption.md)
separately from the checklist.

**Bangumi.** I inspected the [episode collection request and response](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L1231-L1269)
at revision `65d29cf`. It is paged by subject and may filter by episode type.
The [collection entry](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L4081-L4097)
has a [state](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L2340-L2353)
distinct from the [episode fields](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L2596-L2634).
The outer type 2 means watched. Inner type 2 means an opening. Sort order
can differ from the episode number and specials have a separate type.
A page can establish a source mark more precisely than the
[subject collection import](../../capabilities/library/import-bangumi.md). The subject ID
belongs to the request path. The response alone gives us no authoritative
link to this REZICS parent. Pair watched entries by hand. Treat an update
timestamp as insufficient evidence of a viewing date. This is a study of
the public contract and synthetic examples, without account access, copied
implementation or a claim about an app's export format.

**Taiga.** In [v1.4.1](https://github.com/erengy/taiga/tree/v1.4.1)
([GPL v3 or later](https://github.com/erengy/taiga/blob/v1.4.1/LICENSE)),
[media recognition](https://github.com/erengy/taiga/blob/v1.4.1/src/track/media.cpp#L383-L411)
parses the player title and checks episode numbering during identification.
[Range redirection](https://github.com/erengy/taiga/blob/v1.4.1/src/track/recognition_validate.cpp#L66-L99)
can put a continuously numbered episode in a different season record.
[End of playback](https://github.com/erengy/taiga/blob/v1.4.1/src/track/media.cpp#L356-L369)
can trigger a list update. That saves effort for sequential viewing with
a recognized player. A local checklist file supplies neither the playback
event nor verified cross-catalogue relationships. Even a unique title and
number on this page can recur on the next.

## Try to break the comparison

1. Save the first page. Reverse its rows, change episode 2's translation,
   set its mark, remove 3 from the file and explicitly clear 1. Match the
   two changes by ID in catalogue order. Leaving 3 out must preserve it.
   Select just 2, inspect the old and new labels, cancel, then review again.
2. Give a special the same sort number as a regular episode. Include a
   wish for an opening. Only the watched items should be offered. Look at
   each destination separately. Pair the special with one 4 only when the
   viewer can distinguish them. If unsure, leave both alone.
3. Confirm one selection. Read the current marks again before offering
   another page. If a second editor changed the session, reopen the
   current checklist and compare again. A private snapshot may be old.

For a second pass, start with another session for the same parent and use
the file as a reference. An empty checklist plus last year's marks can
otherwise turn a new rewatch into an apparent completion. Nothing is
preselected. The [private archive](../../capabilities/library/export.md) and
[recovery into a fresh session](../../capabilities/library/archive-progress-recovery.md)
serve different jobs. This visit corrects selected marks in the open
session. It does not import repeat history or update the other database.

Manual pairing costs attention, especially with many unknown titles. A
verified, maintained mapping between provider episode IDs and disclosed
direct members would justify showing proposed pairs. An ordered count,
a filename or a match on translated text would still leave the two 4s
unresolved.

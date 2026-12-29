# Which credit would I be correcting?

[Current contract](../../capabilities/catalogue/screen.md#screen-correction-visit-and-return)
and [manga correction origins](../../capabilities/catalogue/book-editing.md#manga-correction-public-origin)

A reader questions the second director on *A Letter to the Morning Star*. The production
register credits Yui Kagawa after Aoi Mizuhara. Should opening the correction form put
the second name into a draft?

**Let the reader check the selected credit and open the current catalogue separately.**
The two views can disagree. A catalogue correction can propose a change to a shared value.
It cannot repair the selected view in place. Starting a draft from the first value could
introduce the very mistake the reader wanted to fix.

## Following a revision back to the present

I opened [Wikidata’s statement guide at its 5 June 2025 revision](https://www.wikidata.org/w/index.php?title=Help:Statements&oldid=2357143980),
followed the older revision to 9 October 2024 and chose the latest revision from there.
The date and the link to the latest version answered two different questions. The
[history guide](https://www.mediawiki.org/w/index.php?title=Help:History&oldid=8524540)
also describes choosing a pair of revisions for comparison. In MediaWiki 1.43.0,
[Article::setOldSubtitle](https://github.com/wikimedia/mediawiki/blob/1.43.0/includes/page/Article.php#L1601-L1738)
checks the requested revision against the latest and builds the available links
([GPL-2.0-or-later](https://github.com/wikimedia/mediawiki/blob/1.43.0/COPYING)).
That implementation is a reference for orientation. I did not inspect the deployed version
or submit an edit.

Wikidata also attaches qualifiers and references to individual statements. Even two rows for
the same person can have different evidence. Keep the citation with the selected credit. Put the
entry ID, Context, any Realm and the available Definition release in a separate disclosure.
That release identifies the definitions used to read the entry. It says nothing about
which film cut the contributor saw or when the credit changed.

[Page protection](https://www.mediawiki.org/w/index.php?title=Help:Protected_pages&oldid=8555665)
illustrates a different obstacle. Someone may be able to read a page but lack permission to
edit it. Opening another view cannot promise permission. If the proposal is denied, the
reader needs the reason and their entered work.

## The same choice on two routes

The [literature page](../../../apps/web/src/features/catalogue/literary-current-visit-view.tsx)
already names a separate Global correction and offers a return. In Chinese, the other
routes mixed English product names into the actions. The film page also lost the return
when a selected read failed. A volume page invited editing even before the reader had
opened an editable view.

| Starting point | What the reader can establish | Where the actions go |
| --- | --- | --- |
| [Film credit](../../../apps/web/src/features/catalogue/screen-profile-reader.tsx) | The current selected statement, its source and the definition used for this reading. The view is read-only. | Return to the validated overview, or open a fresh Global reading of the same work. Retry a failed read without giving up the way back. |
| [Manga volume](../../../apps/web/src/features/catalogue/manga-profile-view.tsx) | The observed volume and the identifiers the public link supplied. A manga overview carries no selected credit. | Return to the original reading when addressable. Otherwise explain the limit and name the general public page. The separate Global visit keeps only a compatible return. |
| Global proposal | Current published facts and available actions. Proposing a change leaves it subject to review. | Inspect the current credit and its citations first. A denied submission keeps the draft in the editor. |

## What changed when I followed the link

In the [routed film example](../../../apps/web/src/stories/catalogue/screen-works/screen-current-visit.stories.tsx),
returning to the Realm showed the second director, position and source again. The separate
correction opened the same film with both directors in catalogue order. Its link needs
the public, locale-prefixed path. The router's internal path can omit the language even
when the editor still looks correct in the same tab.

Opening the [volume editor](../../../apps/web/src/stories/catalogue/manga/catalogue-manga-correction-family.stories.tsx)
directly hid a failure. Following the link from the Realm left the reader at the same choice.
The canonical volume path can stay the same while the query switches from an observed origin
to a public return. Including the query in the correction loader's identity let the reader
reach the current volume and inspect Mika Sora's printed credit and citation. Following the
return led to the original Realm's unavailable page in this example. The public return is a
destination, never a guarantee of access.

In a separate denied proposal, the published page count stayed at 192 and the editor kept
the entered 196 and citation. This is evidence from a local example with a declared denial.
It establishes neither a live write nor draft persistence after closing the editor.

## When comparison would be better

Consider a volume whose Realm credit and Global credit have the same spelling but cite
different editions. The volume handoff has no statement identity. Even a perfect text match
cannot choose the intended statement. If the Global credit is already right, the reader
should leave it alone and return to the volume. A true revision comparison would be more
useful if both sides had addressable revisions of the same statement and the reader could
inspect both. Today the UI can identify the source and reread the target, with no extra
history request, lookup by name, stored copy of the draft or change of permissions.

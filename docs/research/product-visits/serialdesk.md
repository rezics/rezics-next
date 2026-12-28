# Which copy of the chapter should readers see?

[Current contract](../../products/creation/studio.md#manuscript-overview)

**Start with Manuscript overview when several chapters are in flight.** A serial
author wants to publish a correction to the forty-second instalment, keep the same
passage unchanged in a later flashback and pick up an unfinished chapter tomorrow.
Opening the most recent save answers only the last question. The
[outline comparison](releaseaudit.md) can find a changed placement, but a draft with
no visible placement has no row there. A first-time author may have no release at all.

## How authors keep their place

[Reedsy Studio](https://reedsy.com/studio/write-a-book/) puts the order of sections,
chapters and scenes beside the writing. Authors can also share a preview of one
chapter or the whole book. The useful distinction here is scope. Choosing a single
chapter for review should never include a neighbouring private revision by accident.

[Scrivener’s status guide](https://www.literatureandlatte.com/blog/three-ways-to-mark-the-status-of-items-in-your-scrivener-project)
shows how writers use labels, status and icons to see work remaining across a project.
An author can decide a scene is finished. Studio can establish a narrower fact from
the versions it can read, such as a saved draft differing from the outline. A matching
version says nothing about editorial approval.

[novelWriter’s Story View](https://novelwriter.saga-soft.io/docs/user_interface/story_view.html)
uses a refreshable index of chapter information. Its
[tree navigation](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/gui/noveltree.py#L515-L550)
uses a document handle and a key to reach text. I read the
[open-source implementation](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/LICENSE.md)
and product guides. For a serial, the same source document can occupy two positions
with different versions. Opening an editor from a placement needs its occurrence and
the observed outline revision as well as the document.

## The ferry manuscript

I used the signed-in Studio route with a synthetic book in
[the manuscript stories](../../../apps/web/src/stories/content/studio/studio-manuscript.stories.tsx)
at 1280 and 390 pixels. The Web controls and review path were real. Account,
manuscript and publication responses came from a local fixture. No public book was
changed.

1. In **Works**, **Organize** opened a private book with 25 saved drafts and no
   outline entries. A separate unreleased book opened from a chapter with 21
   positions. Both could be organized before the first release.
2. On a longer serial, the first pass stopped at 240 positions on each side and
   240 saved drafts. **Continue comparison** reached 245 positions in each outline
   and 248 saved drafts. **Other saved drafts** included two copies of *Dock notebook*
   with the same save time. One preview mentioned sailing times, the other a tide
   chart. I opened the latter and confirmed its addition to the draft outline. The
   receipt said publication was unchanged.
3. Starting from the same original serial, searching *quay* found three placements.
   One had moved from 9 to 8. Positions 42 and 60 used one document. The draft
   outline chose the west bank at 42 and the east bank at 60. **Open saved draft**
   at 60 opened the west-bank save with a warning about the different version at
   that position. Changing it would have spoiled the flashback.
4. **Review correction** at 42 reached the matching public occurrence. **Compare
   published chapter** established that readers saw a different version. **Back to
   manuscript** retained the search and returned to the same action. I reread the
   exact west-bank version and chose **Review edit**, then **Confirm this exact
   publication**. Reopening the lists showed a match at 42. Positions 23 and 60
   still had private differences. Adding *The last crossing* required a separate
   review and confirmation.

## When to stop

Each pass reads at most twelve pages of twenty entries per list. The draft outline,
released outline and saved chapters have independent cursors. A failed public page
left only twenty public positions observed. Retrying resumed the scan. A withheld
position at 11 remained **Cannot verify** with no release action. A draft outside
the visible main texts may still serve as a translation. Check language alternatives
before confirming a change.

A separate visit moved the outline during confirmation. Studio asked for a refresh
and fresh review. The list records observed versions. Changes to a saved draft can
also occur without moving either outline, so a preview or private comparison checks
the saved version again. Use [Book publishing](../../products/creation/publishing.md)
when the published order, titles or first chapter selection must change together.

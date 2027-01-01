# Choose a publication, chapter and language

[Hosted Book reader](README.md)

Use the current public work and its available publications. A saved position
can select an older readable occurrence, while a new visit can start with the
current release. [Canonical addresses](links.md) keep these choices distinct.

The localized `/books/$id/read` route mounts the reader. Native public catalogue disclosure and the
prepared session resolve URL release and occurrence selections. Links retain bounded return coordinates.
The reader fetches the page again on browser return. On the public work, Continue reading uses the signed-in reader's exact
checkpoint metadata before browsing current publications. An accessible historical chapter may be absent
from today's catalogue list. A withheld checkpoint leaves any available new start to explicit selection.
For a single interactive edition, Read opens the edition’s Story route. For an ordinary edition it opens
the first disclosed root chapter when possible. Readers choose from the work’s inline Contents when
there are several publications or the first chapter is nested. The standalone Subject discovery link also serves reading schedules.
The reader uses Library's native hosted-reading checkpoint with explicit save, resume, clear and block-level
positions. Opening a book leaves Library and Progress unchanged. Hosts use the declared `books/reader/route.tsx`
composition entry.

For the current original’s root Contents, request [published estimates](../../../../../services/kernel/src/content/hosted-reading.md#current-original-estimates)
alongside the opening title. Under the title, show the chapter count and at most one approximate length.
English, French, German and Spanish interfaces prefer words. Chinese, Japanese and Korean prefer characters.
Use the other unit when only that count is available. Keep zero visible and show chapters alone when both
lengths are missing. Leave the note out on earlier releases, a selected language, nested lists, offline
copies and chapters. A missing estimate requires no fallback requests.

## Try another edition

From online Contents with a Subject, [Try another edition](other-publications.tsx) asks for
other publications of that Subject. Dismiss the chooser to keep the current outline. Always
choose the publication and then a chapter. The [two Returns](../../../../../docs/research/product-visits/switchtext.md)
show why the same title, language or number cannot establish a counterpart.

Use [Subject Contents](subject-contents.tsx) with the prepared viewer. Keep the current catalogue
out of the choices, including on later pages. An earlier release in that catalogue has its own
[comparison](current-chapter.tsx). Each request reads at most 20 entries. Reveal eight at a time
with their own cursor. Open one publication at a time and request nested parts only on expansion.
Keep sibling positions one-based within that parent, including withheld slots. The ordered rows
supply neighbour context without requesting candidate bodies. Follow an empty page's continuation
until there is a choice, the end, or an interruption. This never proves a sole publication after a gap.
Returning to the list retains its revealed rows. Count repeated publication
labels in one pass over those rows, avoiding a pairwise scan as the list grows.

Open a fresh [pinned chapter](links.md) with its own body language and Contents return. Leave
the [saved place](progress.md) alone. When it belongs to another catalogue, its details include
the saved entry number when available. Only an explicit replacement can move it to the other
catalogue. Try [The Night Crossing](../../stories/book/reader/edition-trial.stories.tsx) with
the original available, withdrawn, or as the only choice.

## Estimate an edition before opening it

Only [Reading options](../../features/catalogue/literary-reader/edition-reading.tsx) on the expanded Edition
requests estimates during [action resolution](subject-contents-model.ts). Keep checkpoint priority.
After an exhaustive first discovery page identifies one original, use the existing first-root description
request for the current publication with `includeEstimates=1`. Keep children pinned to discovery. Match the
catalogue, publication and source revision across all three observations before offering a start or estimate.
If the description changes or cannot be confirmed, offer Online contents for a new choice. A confirmed
description without figures still supports the usual reading action.

The [current original estimate](../../../../../services/kernel/src/content/hosted-reading.md#current-original-estimates)
counts each eligible default document once and may include extras. It cannot establish completeness.
Keep the number out of saved addresses, historical resumes, translation choices and other Edition rows.

## Compare an original with a catalogue entry

The [public opening](opening-contents-read.ts) requests the same figures on its existing current
description read. Match the exact public opening header, publication and source revision to the
opening and root page. The short line identifies the serial even when it has no Wiki entry. A
missing estimate leaves the Contents link and any public references usable.

A guest can sign in and return to this opening revision. Signed-in visitors can expand
**Compare counts** on a publicly identified Work or Edition and
choose one available figure. Use the existing public label reads. A title, a single reference or a
second publication never selects a destination. The tab keeps [one choice](opening-estimate.ts)
bound to the reader, locale, opening, publication, target and field. The URL contains only the
ordinary field and an opaque visit key. Sharing or reloading the URL cannot seed a draft.

[Compare](../opening-count-review.tsx) with the selected entry's current Global count under its
ordinary editing permissions. Show the source and observation time. Keep zero distinct from absence.
An identical value leaves the existing assertion and citations alone. A new figure starts without
the previous figure's citations. Recheck the public opening and all the figures on entry and before
sending the reviewed edit. Withdrawal, unavailable evidence, a changed publication or different
counts on the same publication require a fresh comparison. The editor keeps the usual selected
candidate precondition, confirmation and receipt. Content and Wiki have independent reads and writes.
A confirmed contribution does not follow subsequent changes to the serial.

In [Installed Reader](../../stories/book/reader/installed-reader.stories.tsx), open **Compare a serial
with a work or edition** to choose the work's 47 characters or the expanded edition's zero. Compare
either with the same 62-character afterword. **Serial withdrawn during edition review** follows the
edition decision through a failed recheck. No catalogue write is attempted.

## Story route in Contents

The selected publication can advertise a Gamebook entry. On the work’s inline Contents, read the exact
publication alongside its first root page. Offer **Story route** once above that edition’s outline only
when the release and source match. A missing offer leaves the chapter links available. Discovery never
loads the story, a chapter body or the reader’s interactive save.

The hosted reader opens fresh interactive Contents on **Story route**. A specific chapter selection,
part or continuation opens **Chapters**. The reader remembers a root Chapters selection for the same
publication, session and reading language during navigation. The tab keeps the native outline, nested
parts, chapter checkpoint and exact links. A failed route leaves Chapters usable. An ordinary edition
uses its existing Contents without route controls.

Choose **Start story** or **Continue story** to play the selected edition. A visit number identifies
an exact step, even when a path returns to the same passage. The route shows the latest three visits
along that path. **Earlier steps** expands the window to six. A read-only save allows opening the
current visit.

After a choice or bookmark, **My visits** in Contents and in play share the same
[branch history](../../narrata/README.md#reading-and-returning). The list groups visits by the
decision where the path diverged. Readers can filter it to bookmarks or reached endings.
**Show on story route** centres the diagram on an earlier visit without moving the save.
**Current route** restores the active view. Opening a visit for play lets the reader choose
again and keeps the other paths.

Unvisited destinations and their links stay hidden on the route until the reader chooses
**Show spoilers**. It reveals up to two destinations from the displayed passage. Other destinations
load on request. Extra choices open in batches of eight. Follow a branch to inspect the next
choices or return to the route. A repeated passage is marked when a branch loops within the last
eight previews. A delayed preview can be retried on its branch. Hiding spoilers discards the
results. Showing them again rechecks access. Preview links open the exact native chapter in a
new tab without changing play. The diagram never needs a complete publication graph.

**Read full chapter** opens the exact chapter and language on screen. **Interactive reading**
by the chapter title returns to play. The [same-tab link](reading-link.tsx) keeps the
[Library return](../../library/activity/README.md#show-the-saved-publication) for the same Book and Subject.
The [reading address](../../narrata/reading-address.ts) retains the originating Contents page only
for the same placement. A different placement or release can still return to the work or catalogue.
Changing the reading language in play updates the address and preserves the visit across refresh.

An ordinary chapter shows the author's default text. **Read alternate passages** opens the
[other versions of a paragraph](../../narrata/free-passage.tsx) without applying any choice or
reading the story save. Open the alternatives before searching or
[bookmarking a quotation](progress.md#passage-bookmarks). The ordinary chapter checkpoint remains
independent of the interactive save.

The [Contents stories](../../narrata/contents/gamebook.stories.tsx) pair a nested native outline with
first, repeated and read-only visits. The [Storm Ledger](../../narrata/storm-ledger-reader.stories.tsx)
covers the journey between Contents, play and a selected visit.
[Night Watch](../../narrata/continuous-reading.stories.tsx) covers inline reading, a quay detour,
revising an earlier choice and retrieving the first path.

## Chapters and online reading

A Book, edition or volume can list Chapter Subjects in Contents before any text is published.
**Chapter records** and its search results open catalogue entries. **Read online** opens the hosted
outline. A catalogue row alone cannot establish text availability. The native order and `schema:position` come
from the holder’s `rezics:chapter` assertions. The same Chapter can belong to several books or occur more than
once. Its incoming assertion selects the parent and the precise row to focus on return. Previous and Next
require that exact row in the parent’s current forward list. Changing the parent changes both neighbours.
After switching to the ordinary online outline, return to its **Read online** tab. Leave the previous
catalogue row and search token on the catalogue side.

The list reveals eight rows at a time. **Go to chapter** and **Catch me up** accept a printed number
or the interface language’s chapter label. For example, in Chinese, `第1601章` and `第 １６０１ 章`
both resolve to `1601`. The [fields](chapter-number.ts) accept fullwidth digits, signs and decimal
points and keep the exact decimal value. Spaces may surround the number. A split number, range or
chapter title leaves the field open for correction. Only the number goes to the lookup.

In **Go to chapter**, press Enter or use the arrow. **First page** clears the number and returns focus to the field.
In **Edit chapters**, this also keeps the entries already checked. A gap in Contents shows the
surrounding rows without selecting a substitute. Ties stay in native order. Selecting a row stores the
Chapter ID, statement ID and numeric position (or the unnumbered group) in the parent Contents address.
A cold return reads at that key and strictly before it, up to 24 placements per direction. Each request
rechecks the reader and redacts spoilers before sending labels to the browser. Automatically cross
empty and duplicate-only windows. In a Chapter record, if the exact row is the only forward result,
also look for its next entry. Stop on a changed assertion. Nothing requires a total or the preceding pages.

Subject, record, outline, publication and language lists follow up to 32 fresh continuations at a
time while visible and online. Readers can stop or resume checking. Populated lists still offer a
choice to reveal more. A failed request waits for Retry. Never advance a repeated cursor automatically.

A Chapter shows its book and printed position with the link to Contents. Keep the full position visible
when switching between entries in the same edition. **Read online** on the record opens the exact text.
Include its title when it differs from the record and its language when known. An entry without a linked
text can still have reviews and quotes. Previous and next entries open other records.

The live Chapter overview shows [favorite and collection actions](../../features/pages/chapter-subject-actions.tsx)
alongside the reading and navigation links. Save the Chapter Subject, independent of its edition,
text language and the reader’s passage bookmarks. Show the Chapter’s own discussion on the overview
and link its heading to the full discussion.

**Back to chapter record** returns to `#chapter-record` on the same Subject overview. Retain the selected
placement even on a direct visit with no incoming address. Preserve a search origin for that placement.
Focus the chapter region before Collections and ratings. Returning to Contents focuses the exact row or
the missing-entry message, unless the reader has already moved. A missing or withheld incoming
placement leaves the book selector unset and offers no neighbouring chapters. A reader may explicitly
choose another disclosed placement. The Reader return then carries that choice. A placement selected from
[edition comparison](../../features/catalogue/literary-reader/README.md#finding-and-comparing-editions)
uses the same return path and neighbour rules.

Link a reading accepts a public Reader link copied from the exact published chapter. The ordinary correction
workflow proposes the `rezics:hostedChapter` value with that source. Only an accepted statement and matching
disclosed metadata can expose **Read online** on the Chapter. The [placement check](../../../../../packages/composition/src/chapter-discovery.ts)
requires the exact live incoming statement when the reading names a placement. Without a qualifier, a
standalone Chapter or a single placement after the inverse list ends can show the reading. A partial
window cannot establish uniqueness. Retry an inverse list that is still updating or repeats a cursor.
Confirm the selected entry before proposing an ambiguous binding.
Changing parents rechecks links and prevents an earlier confirmation from binding the new placement.

The release, occurrence, language, Post or manuscript, revision and digest must agree. Matching titles or
numbers never create a link. The Reader returns to this Chapter and preserves the selected parent. The
catalogue identity, discussion and collections survive a withheld or replaced text.

See [Dream of the Red Chamber](../../stories/book/works/dream-of-the-red-chamber.stories.tsx) for a 120-row
example. Open Chapter 1 directly as a guest. Chapter 2 has the same title as a hosted item and no explicit match.
In [The Lantern Ships](../../stories/book/works/the-lantern-ships.stories.tsx), jump to 1600 of 2000,
switch to the same passage at 16 or an anthology at 2, or advance through both chapters numbered 1601.
Open **Harbour lanterns** directly or from Editions. Compare the two Post revisions cited at positions
4 and 6. For the unlinked opening, use **Copy the opening excerpt link** → **More actions** → **Copy link**.
In **Propose the excerpt for No. 1**, open **Edit chapter** → **Link a reading**, paste the link and
confirm the first entry of the expanded edition. The receipt identifies the submitted reading, entry and
revision. Open its pending proposal and choose **Back to chapter record**. The same reader returns to the
submitted placement within this visit. No. 1 stays unlinked during review and No. 6 keeps its cited Post.
Only the expanded afterword cites a manuscript, even though another Chapter has the same title.

## Finding chapters

Contents keeps the ordinary directory and printed jump in place. **Search chapters** opens a dialog
for the active source. Opening the dialog makes no chapter search. Open chapter type, tags and characters
independently. Each picker requests its own values on expansion and keeps its search and page while
another opens. Changing a draft condition refreshes the other open pickers that depend on it.
**Search** applies those choices and the title together. **All chapters** returns to the existing
directory and its expanded branches.

Catalogue entries belong to their exact holder. A series groups hits under the ordered volume that contains
them. Read online uses the chosen catalogue, publication and source revisions. Only linked, disclosed Web
entries can match. The ordinary online outline still includes unlinked readings. Previous and Next retain
the narrative order of the selected parent. From a Character's appearances, **Chapters in this book**
starts a fresh search for recorded appearances in the selected work.

The [chapter search](chapter-search.tsx) requests eight placements at a time and independent facet windows
of ten. A type belongs to the placement. Tags and characters must occur on that chapter. Multiple choices
within a dimension match any by default. **Require all** makes each selected tag or each character necessary
within the same chapter. An empty result describes the recorded facts within the current disclosure.

While the page is visible and online, a pending or empty window with a fresh cursor advances until
matches arrive, the search ends or the reader stops. After 64 such reads, resume from the last cursor.
An interruption or a repeated cursor stops the search. Additional matches still use **Show more**.
Failures offer retry and leave All chapters accessible. A direct trip to a result keeps one bounded return
in the current tab for 30 minutes, tied to the work, reader, context, locale and spoiler setting. It holds
the query, cursor, publication and exact focus coordinates. Labels and reading content come from fresh reads.
The public return address carries the placement and an opaque token. It never carries a search cursor,
private title query or disclosure preference. If the original match is missing, no substitute receives focus.

In [The Lantern Ships](../../stories/book/works/the-lantern-ships.stories.tsx), select Extra, Mira Vale,
Sol Reed and Require all. Only placement 1600 matches. The same passage at 16 is main text. Search the
series for extras across both volumes or try the Memory tag to exercise deferred preparation.

## Character trails and catch-up

Open **Character trail** in Contents or start from an admitted Character, work cast or story arc
appearance. The work supplies the search scope. Only [current chapter evidence](../../../../../services/kernel/src/semantic/chapter-discovery.md#character-trails-and-stopping-points)
can place that person in a chapter. Choose a second character to require both on each result. A
shared chapter can contain separate scenes. **Evidence** opens the exact assertion for each person.
The chapter's Discussion keeps readers' interpretations with their authors.

Choose up to 13 results from the catalogue or its volumes. The [selection](character-trail.tsx)
keeps each placement even when the same Chapter appears twice. Review and reorder the stops before
downloading the coordinates or saving a private list. A published reading has its own revision and
occurrence. Keep its direct link separate from a catalogue plan. A return from one result remembers
the chosen placement keys in the same tab and rebuilds labels from current rows. If any pick is
absent from the restored window, review again before saving.

For one book or edition, **Catch me up** asks for the last printed chapter the reader finished.
A unique match opens the recap directly. If that number occurs more than once, choose its entry in Contents order. The stop is the exact
placement, including its statement. The [picker](subject-contents-read.ts) passes only matching
coordinates to the browser. The recap starts at that placement and lists recorded appearances
latest first at spoiler level zero. It omits chapter titles, profile summaries, other characters
and unreviewed prose. It can repeat names the reader just selected. Names never enter the saved
return. Open a chapter or its evidence deliberately to leave this view. **Return to selected chapter**
works even when that chapter contains no matching character. Changing this stop never changes progress.

In The Lantern Ships, choose Mira Vale and Sol Reed. Positions 16 and 1600 are distinct placements
of one chapter. With Mira alone, the first 1601 stop excludes the later interlude at 1601.
The second stop includes it. Sol Reed's trail continues onto a second page.

## Atlas references

A Blocks chapter or public opening can show an Atlas beside the passage. The reference selects a released
revision or follows the Atlas publication. Its original Post sources are checked separately for this viewer.
Losing a source hides its map while the chapter remains readable. Offline chapters and print retain the
authored fallback. Unknown extension versions keep that fallback in every reader. While focus is in the
map, arrow keys stay with the map. Chapter search skips its interactive controls and private progress.

Chapter conditions use the chapter's one-based place among chapters in the selected release, including
chapters in earlier parts. The first previous-chapter page carries `originChapter` for the exact release.
A sibling position, a title, a checkpoint and the placement in a newer release
cannot establish it. Without a confirmed ordinal the reader can still reveal a spoiler deliberately.
The opening has no chapter number. [Interactive reading](../../narrata/README.md#atlas-blocks-in-a-passage)
uses confirmed options instead.

## Chapter body languages

The reader offers actual published chapter title/body languages and Automatic under Content's
[language-selection contract](../../../../../services/kernel/src/content/hosted-authoring.md#chapter-body-languages).
This control chooses authored chapter content independently of interface locale. It consumes native, currently
readable alternatives; it does not infer translations from labels or text, manufacture bodies, or inspect private
drafts. Direction and language annotations describe the selected body rather than authorizing another selection.

Keep the language preference separate from the exact `BookSelection.body`. When creating a new chapter destination,
use the explicit language, ordered preferred-language keys and declared default through Content's native selection.
Render its selected title. The Reading label describes the body on screen. Mark the selected preference when its
control is visible, including Automatic. An exact body link without a preference leaves every choice unmarked.
Outline, previous/next and browser navigation preserve the preference while admitting the chosen exact address.
Changing the control explicitly selects a new body address; refresh,
preference changes and later publication/draft edits never silently replace a pinned body. A revoked or concealed
pinned alternative is unavailable, and its private language metadata is absent from choices. Missing preferences may
fall back only while creating a new selection, with the actual served language reported.

The chooser uses the existing bounded native page/continuation and current-viewer lifetime. Retire its options and
pending responses when viewer, catalogue, frozen publication or occurrence changes; no per-language body prefetch or
whole-book scan. Saved reading checkpoints retain their exact body identity. Do not carry a block offset into a
different language body. Extend the existing native author-to-reader journey and mounted reader tests to prove
published alternatives, fallback, exact-link preservation and access revocation; source presence alone is not parity.

Opening the language chooser requests up to 20 native alternatives. Each page change replaces just that
metadata. The shared [visited page controls](../../search/visited-page-navigation.tsx) retain up to eight
earlier cursors and the number reached from the first page. Skip empty pages while the tool is open.
After failure, Retry repeats the exact request and First page restarts the list. Keyboard focus follows
the first choice, the available continuation or Retry while the reader stays in the chooser.
Selection performs one body-free native metadata choice,
then opens the resulting exact address through the ordinary reader. Prepared viewer and current-publication fences
apply to both operations. Display controls add no body read or language inference. Caller preferences use the shared
`@rezics/definitions/language` grammar and bounded exact-key order. The exact body fields in the
[reader address](links.md#production-admission-and-links) stay separate from `language` and `preferred` for future destinations.
Omission of the language key pins the semantic canonical default, not a guessed tag. Contents, ancestors and
previous/next propagate preference while preserving the current body's exact selector. A different preference
retires revealed outline pages, including across pending route remounts. Content binds each continuation to the
language query. When readers switch preferences, Contents keeps the parent and exact new chapter selection and
opens that parent's first page. With the same preference it keeps the originating page.

A ready online chapter or contents page shows an earlier published version note when its selected release and
the independently observed current release are both known and differ. The heading refers to the note as its
accessible description. On a chapter, **Current publication** groups the separate Contents, open and compare
actions. Closing the disclosure discards comparison results. Contents here and **Open the current publication**
on an earlier contents page start at the first page of root contents for the same Book, resolving the public
release on activation. A moved occurrence can have a different body, translation or
parent in that release. The link keeps the reader's language preference and independent work and chooser returns.
It carries no release, occurrence, body selection, chapter position, branch or contents cursor. The original
chapter, language choices and neighbouring chapters stay on the selected release. Browser Back reopens the
earlier address under fresh admission.

On an earlier online chapter, **Open this chapter in the current publication** resolves the same catalogue
and stable occurrence under the prepared viewer and the reader's explicit language preference. Only activation
requests current public metadata for that occurrence and confirms the public head. Both must match the release
and structure observed independently by the page. A match opens a new visit with the exact newly selected
body and the first Contents page of its current parent, retaining the admitted work and chooser returns.
Browser Back returns to the earlier chapter. The action carries no earlier body selector, block, draft or
contents cursor and never searches by title or position. If the chapter disappears, access changes or the
publication moves again, the reader keeps the earlier page and the separate root link. Transient failures
allow retry. A change of viewer or page retires any pending response.

**Compare with the current publication** keeps the earlier chapter open and asks for that same placement
plus one native next slot in the observed current release. The reader compares the exact selected source,
revision, digest and language locally. Different selections can follow from language fallback. The result
describes neither a textual edit nor the reader's progress. Compare successor order only when both releases
provide evidence. A withheld or sparse slot cannot prove an end and never triggers another page.
A different verified parent indicates a chapter move. To compare the wording before a saved place,
use the separate [Bookmarks review](progress.md#review-changes-at-a-saved-place).

**Continue to the next chapter in the current publication** rechecks the anchor, the displayed successor
and the public head before opening the exact successor in its own parent. A mismatch keeps the original
chapter open. Closing the comparison discards the result. Ordinary Previous and Next stay on the earlier
release. No body prefetch, checkpoint, notification or subscription participates in this comparison.

## Book opening

An author can share the opening of an original Book before releasing any chapters. Open it from
Studio, a shared link or the **Book opening** action in an admitted chapter or contents page.
The address `/{locale}/books/{catalogueId}/read?view=opening` selects the current published introduction
alone. Browser Back returns to the prior chapter or contents address. An older chapter release can
therefore lead to a newer introduction. Private opening edits leave this address, its title and Subject
references unchanged for readers. Publishing a correction changes the opening at the same address and
preserves released chapter links. Withdrawing the opening stops public access across releases.

A link from **My reports** adds `openingRevision`. The reader compares it with the current public
revision before displaying text or resolving images. When the two differ, the reader offers a
separate link to the current opening. The Content request always asks for the public head alone.

The route carries only the catalogue identity. The mounted reader requests the
[published opening](../../../../../services/kernel/src/content/manuscript.md#read-a-published-opening)
under the current session, checks the document and its digest, and reads illustrations for that version.
A session or address change retires the read. Opening a Book this way neither saves chapter progress
nor searches downloaded chapters. A withdrawn opening cannot be recovered from a prior visit.

Subject links depend on separate public reads of the author's references, four at a time. An unavailable
reference cannot prevent reading the opening. **Contents** becomes available when the public root has
a disclosed entry or another page, and the current release still identifies the same opening. If the entire
first page is unavailable, readers can still reach the next one. Contents requests fresh cursors for the
actual reader. If the contents request fails, **Retry loading contents** repeats the public read
without replacing the introduction. An opening with no public release needs no contents link.

On a [shared original](../../stories/book/reader/shared-original.stories.tsx) with no Subject references,
a guest can go straight to the named chapter beside **Contents**. Use the same public root read and
chapter address as Contents. Offer the shortcut only for an available manuscript chapter at position
zero of a non-interactive release. Never skip a slot or select a chapter from the estimate. The
chapter route checks access again before reading the body. If the shared opening is missing, offer
retry without guessing why or substituting a same-name catalogue entry.

When a reader opens the introduction from a chapter, the active visit retains a return to that exact
chapter. The contents link preserves the reader's language and catalogue return. Shared opening links,
reports and new tabs start independently. A direct trip to the opening or a chapter reference can
also return to the visible block on the same release, chapter version and language. The browser
keeps that position in memory for one trip. A session change, another destination, an explicit
fragment or reader input cancels the return.

## Chapter references

After an original chapter, the reader shows the licence saved with that version. Expand **Subject references**
to look up the linked entries four at a time. The links belong to the exact release, placement and language
on screen. A later edit to the manuscript or opening leaves those references unchanged. A reference can
identify a character, place or other entry. It never sets the Book’s Library identity or discussion destination.

The reader requests public labels independently and omits inaccessible links. A chapter without references
is still readable. A reused Post keeps its own source, and downloaded copies retain their existing format.

## Published volumes

The [inline contents list](native-contents.tsx) keeps its eight-row reveal and each row’s source cursor.
If the first page has no visible rows, check up to three advancing addresses for the same relation.
After **Show more**, allow the requested page and up to three further empty pages. Pause in a hidden
format. A failed read can retry its exact address. Retain no empty bodies and do not follow a repeated
cursor or change the reader, publication, release or language to find a row.

# Keep the bell after dusk

[Current contract](../../../apps/browser-extension/README.md#highlight-a-match)

**Use Connect when the evidence is a specific occurrence in a saved
copy.** I want to quote the last bell in a field log. The same sentence
appears in the first observation and twice near the end. Only the last
one follows dusk. My reading place is still in the introduction.

## The gap between finding and marking

I opened **Web clipper → Saved → Find text** in the local Chromium
renderer with 217 fictional clips. Three copies shared a title and
address. I kept the [earlier search study's](clipfind.md) 185,177-character
log and reading place, starting with its last sentence unmarked.

Searching for “bell reached” gave one, one and three matches. Match 3
of the oldest copy showed the right context in Part 157, Character 954.
There was no way to keep it there. Opening the copy from Read later would
resume in Part 1. Both a fresh search from the beginning and a jump to
the right part alone could still land on the wrong bell.

## What a selected match means

These are observations from public manuals and tagged code. I did not
use signed-in accounts or test paid features.

- [Readwise Reader](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes)
  describes paragraph-level keyboard highlighting and a choice to make
  text selection create a mark automatically. For this pair of mentions
  in one paragraph, use the narrower range the search already identified.
  Require an explicit save so an exploratory search leaves no marks.
- [Raindrop.io](https://help.raindrop.io/highlights) describes selecting
  text and picking a color to save it, with a separate action for a note.
  Keep highlighting possible without typing. Leave the private note and
  source link out of a reading note until separately chosen.
- In [PDF.js v5.4.624](https://github.com/mozilla/pdf.js/blob/v5.4.624/LICENSE)
  (Apache 2.0), the [find controller](https://github.com/mozilla/pdf.js/blob/v5.4.624/web/pdf_find_controller.js#L1109-L1127)
  tracks the selected page and match. The [text highlighter](https://github.com/mozilla/pdf.js/blob/v5.4.624/web/text_highlighter.js#L230-L278)
  distinguishes that occurrence when rendering. The [annotation editor](https://github.com/mozilla/pdf.js/blob/v5.4.624/src/display/editor/highlight.js#L1043-L1064)
  serializes highlight geometry separately. In Connect the reader can
  change font size and panel width. Keep offsets in the immutable saved
  text and use the ordinal only to return during this search.

## From the last observation to a reading note

On the long log I compared keeping the action at the start of the article
with keeping it beside the current location as I scrolled. The first
layout lost the action above the viewport. Keeping the position and action
on a second row also left the arrows and text size control within reach
on a 320-pixel panel.

I opened **Highlight match**, checked “After dusk” beside the marked words
and pressed Escape. The reader returned to the last bell. I reopened it,
kept a draft, resumed it and saved the highlight. Including the search
phrase in the note gave a fourth match under **All**. The body occurrence
remained number three. Editing the note brought the total back to three.

After reload, **Highlights** showed Part 157, Character 954. I checked
that entry and opened **Reading note**. The preview kept “bell reached”
and its position. Surrounding sentences, source link and my private
comment stayed out. Opting in to the comment included it. The introduction
was still my reading place, and the other copies were untouched.

In the [catalogue example](../../../apps/browser-extension/src/stories/capture/clipper.stories.tsx)
a different draft already occupied the copy. I returned without disturbing
it, then deliberately resumed and discarded it. The third occurrence
overlapped an existing longer highlight. The editor blocked it and let
me mark the second occurrence instead.

I also changed the copy after search and again during editing. Both
visits cleared the stale result and required a refresh. Changing the
research set required choosing its current membership. A deleted entry
could not redirect an edit to another capture with the same address.
These visits used a local device store and a mounted panel with simulated
browser services. They did not use a live site or an installed extension.

## When to keep the original document

A quotation spanning two reading parts can be found in full. Connect
cannot store it as a single highlight. Shorten the query or keep two
separate passages if that preserves the argument. If a reviewer must
inspect the printed layout of one passage crossing a page break, keep
the original PDF in a document reader. Positions in reflowed saved text
cannot establish that layout.

# Can two readings become one private memo while another draft is open?

[Current contract](../../../apps/web/src/knowledge/writing.md#start-a-private-memo-from-connect)

A student is halfway through a pinned field checklist. The evening recording
repeats a phrase from the morning session. They want to compare only the evening
occurrence with a tide observation from another article. The cable annotation
matters. The recording URL identifies a private take.

The [notebook handoff](webinbox.md) already distinguishes occurrences. Ordinary
memos had a gap at the same point. Pasting into the open editor mixed the
checklist with every copied passage, annotation and address. Starting a notebook
document required a different destination. The decision here is to reuse the
passage review and open one editable private memo, keeping the checklist in
the existing draft slot.

## How other tools decide where text goes

I compared public product documentation and the pinned implementation below.
These observations cover documented behavior and source code. I did not sign
in to a competing service or install an extension.

- [Readwise's Obsidian export](https://docs.readwise.io/readwise/docs/exporting-highlights/obsidian)
  typically creates a page per document. Later highlights append to that page,
  leaving earlier edits alone. Templates can include notes, tags and a link
  back to the highlight. That works for an accumulating source log. Here the
  unit is the comparison. Keep both citations in one memo, retain the exact
  location of each quotation and give the writer separate control of notes
  and links. A repeated paste carries no authority to update a saved memo.
- [Obsidian Web Clipper's Highlighter](https://help.obsidian.md/web-clipper/highlight)
  supports inline highlighting, highlights alone or the original content.
  The choice changes how much surrounding text travels. A Connect
  [Reading note](../../../apps/browser-extension/src/capture/reading-note.ts)
  can already omit the article, its name or a private note. Use only the
  [reviewed Markdown](../../../apps/browser-extension/src/capture/clip-export.ts).
  Start every passage unchecked. Never look up the original to fill gaps.
- The [Web Clipper 1.8.6 note writer](https://github.com/obsidianmd/obsidian-clipper/blob/1.8.6/src/utils/obsidian-note-creator.ts)
  ([MIT](https://github.com/obsidianmd/obsidian-clipper/blob/1.8.6/LICENSE))
  encodes operations such as append and prepend, including daily notes, in an
  Obsidian URI. Its clipboard delivery can fall back to content in the URI.
  In Notes a destination is already open and may contain unsaved writing.
  Keep the handoff inside the editor, leave the URL untouched and make
  setting aside the open draft an explicit choice. Only Save starts a write.

## Follow the comparison through an interrupted save

1. Use the [memo stories](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
   with **LostResponse**. Type a checklist and pin it. In Connect use the
   [highlight fixtures](../../../apps/browser-extension/src/stories/capture/fixtures.ts)
   to prepare a Reading note with the two breakwater recordings, Tides and a
   third source without its name. Include the full breakwater URL and both
   recording notes in the copy.
2. Paste the Markdown into **Paste from Connect**. Choose Part 2, Character 446
   and its cable annotation, then the named Tides passage. Include the URL,
   preview and cancel. The pinned checklist should still be there. Reopen
   with an empty review. Repeat, then remove the URL through **Edit selection**.
   Check the preview from its first citation through the second passage.
3. Set the checklist aside on confirmation. Check that a third draft cannot
   displace either one. Add an observation to the editable memo and save.
   Retry the same action after the lost reply. Once acknowledged, retry only
   the failed read. Look for a single recent memo with the observation and
   without the address, morning annotation, third citation or checklist.
   Resume the checklist and check its pin.
4. From **Recent**, try the reverse choice in a clean composer. Include the
   address and the unnamed source and leave out both annotations. The full
   address stays text, and the source keeps its supplied number.

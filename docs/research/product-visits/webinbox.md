# Which of two identical passages belongs in the notebook?

[Current contract](../../../apps/web/src/knowledge/writing.md#write-from-connect)

**Use Connect and Notes for a reviewed excerpt in a new notebook note.** A student
has a field journal in Read later. The same sentence describes a noise at two points
in the article. Only the second observation was made with the microphone unplugged.
The student's explanation names a participant. The source URL contains a private
query and a fragment. Keeping the sentence without its location loses the distinction.
Copying everything discloses the explanation and address.

[Finding the saved occurrence](clipdesk.md) answers the reading question. This visit
continues from that copy to a different owner, the student's notebook. It covers
clipping (04) and reading later (06).

## What the other products carry

I inspected public help pages and the pinned source below. I did not connect an
account, install a competing extension or exercise a paid feature. The choices
for REZICS are my interpretation.

| Operation | Published evidence | Decision for the student |
| --- | --- | --- |
| Find a marked article and distinguish a second copy | Raindrop's [Highlights](https://help.raindrop.io/highlights) separates the marked words from a paid annotation. Showing marks on revisits requires site access. Its [Duplicates filter](https://help.raindrop.io/duplicates) shows the extra copies after normalizing addresses, including fragments and tracking parameters. | Keep the profile's marks and notes separate. Compare two pasted sources with matching citations or addresses. A fragment can identify the recording, so never strip it to decide which copy to keep. |
| Reopen a source after another highlight | The [Readwise export guide](https://docs.readwise.io/readwise/docs/exporting-highlights/obsidian) describes a new page for a new source, later highlights appended to an existing page, and configurable synchronization. The default highlight template links back to the highlight and can include notes and tags. | Attach the location to every chosen quotation. The exported citation cannot identify a writable destination or authorize future appends. A deliberate second paste can contain different evidence, even when its title matches. |
| Choose how much of a page to send | Obsidian's [Highlighter](https://help.obsidian.md/web-clipper/highlight) can mark the article inline, replace the article with highlights or leave it alone. [Templates](https://help.obsidian.md/web-clipper/templates) can target a new, existing or daily note and use the first matching trigger. | Start with only the chosen highlights. Keep the ordinary page export separate. Ask for a notebook and preview its parent and Subject. A site rule cannot determine which class is allowed to read the draft. |

In [Obsidian Web Clipper 1.8.6](https://github.com/obsidianmd/obsidian-clipper/releases/tag/1.8.6)
([MIT](https://github.com/obsidianmd/obsidian-clipper/blob/1.8.6/LICENSE)), the
[note writer](https://github.com/obsidianmd/obsidian-clipper/blob/1.8.6/src/utils/obsidian-note-creator.ts)
constructs a URI for the destination and operation. Its clipboard path can fall back
to carrying the content in the URI after a failed copy. The
[opener](https://github.com/obsidianmd/obsidian-clipper/blob/1.8.6/src/utils/obsidian-url.ts)
distinguishes Android Chromium from the ordinary active tab. This is source
evidence about delivery attempts. It cannot establish that the right vault
received a note. For REZICS a failed copy leaves the preview selectable.
A sign-in return can carry an admitted public Subject, never the clipboard text.

## Walk the handoff twice

1. In **Saved → Highlights**, reopen the article. In **Copy highlights** choose
   the two occurrences and leave the private note and URL out. The
   [portable preview](../../../apps/browser-extension/src/capture/clip-export.ts)
   carries the byline, title, site, available publication and access dates and
   the part and character of each selection. Copy Markdown. No surrounding
   article or device identity is needed.
2. Open **New notebook note**. Choose a Subject if the clips lack a common one.
   Sign in if needed, select an owned notebook and confirm its placement, or
   create a notebook. A private memo remains a separate destination. Opening
   the route leaves the article in Connect.
3. At the blank note choose **Paste from Connect**. Paste the preview and
   select the later occurrence. **Paste more** with another copy that includes
   a private annotation and the full address. Compare the numbered sources.
   The second occurrence has the same words as the first. Its position, the
   complete citation and any supplied address help distinguish them. Neither
   extra field enters the note until chosen. The second review cannot recover
   anything omitted in Connect. Text itself can contain a private link.
4. Preview, correct the selection and insert. Check the draft before creating
   the document. If someone shared the notebook meanwhile, change location
   and confirm it. If the response is lost, retry the same save. Reopen the
   saved document through Notes. Return to Connect to inspect the original
   mark or to prepare another selection. The saved note is independent.

In the local Web example the old Markdown importer required a file and the
unlinked clip opened only a private memo. The notebook chooser and a paste
review let the student keep a single text copy across sign-in. Desktop uses a
dialog over the draft. On a phone a sheet gives the selections and destination
separate steps so the keyboard need not cover the final choice.

## When to keep a synchronized workflow

Suppose the student keeps two editions of the same article with identical title,
byline and access date. Each has the same sentence at the same position. The only
distinction is a private query that the student correctly withheld. The remaining
citation cannot prove which edition supplied either quote. The student can return
to Connect and add a safe distinguishing label before copying again.

Now require tomorrow's new marks to land in the corresponding existing notes on
another device, once each after reconnecting. A paste review cannot establish that
mapping across visits. Keep a synchronized integration such as Readwise for the
append workflow, and verify edition handling there before relying on it. Replacing
that use requires durable source and destination identity, explicit authority
for later writes and recovery from interrupted delivery.

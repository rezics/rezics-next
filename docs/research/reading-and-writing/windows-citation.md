# Can a writer tell which pasted citations are out of date?

[Current contract](../../capabilities/catalogue/overview.md#in-text-references)

**A new bibliography can make an unchanged citation point to the wrong edition.**
Keep the old matching bibliography with the draft. Compare the source behind each
number before replacing the list. A successful check in [Cite](../../products/knowledge/cite.md)
only establishes which references the writer can copy now. It cannot tell which
sentences still contain an earlier copy.

## Two pages with the same number

In the [Writer story](../../../apps/web/src/stories/catalogue/cite.stories.tsx),
use the [synthetic editions](../../../apps/web/src/kernel/fixtures/book-showcase.ts)
of *The Atlas of Borrowed Days*. Add the hardback (ISBN 9784991000027) at `p. 10`,
the paperback (9784991000034) at `p. 10` and the hardback again at `p. 45`.
Choose **Check & export** and **In text**. Select all three passages and retain the
markers and **Matching bibliography**. Move the paperback up one place, check again
and repeat the selection.

| Copy | Selected text in list order | Reference 1 | Reference 2 |
| --- | --- | --- | --- |
| Before | `[1, p. 10] [2, p. 10] [1, p. 45]` | Hardback | Paperback |
| After | `[1, p. 10] [2, p. 10] [2, p. 45]` | Paperback | Hardback |

Compare just the first two markers. Even the **pair** is identical. If the first
sentence quoted the hardback and the second quoted the paperback, both citations
now point to the wrong book when only the bibliography is replaced. The untouched
third passage also needs a new number. Neither book needed a catalogue edit.

Use the entry IDs in the old list to recover the intended editions. Here, replace
the first sentence's marker with `[2, p. 10]`, the second with `[1, p. 10]` and
the third with `[2, p. 45]`. If the old list is lost, verify each passage against
the copies. Searching for `[1, p. 10]` alone cannot distinguish drafts.

## What a connected document can check

**Zotero in Word.** The [Word guide](https://www.zotero.org/support/word_processor_plugin_usage#citing)
gives a useful diagnostic. Open the citation and select its item. An orphan lacks
**Show in Library**. Another contributor's private item and a deleted item can
both produce that result. Readable text alone cannot establish a live connection.
For a connected item, correct the library record and use **Refresh**. Keep the
page or prefix in the citation editor. [Keeping a direct text edit](https://www.zotero.org/support/word_processor_plugin_usage#other_changes)
can leave that citation unchanged through later updates.

The distinction is visible in [Zotero 11.0.0](https://github.com/zotero/zotero/releases/tag/11.0.0),
commit `05bb142` ([AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/xpcom/integration.js#L9-L14)).

- The [field data](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/xpcom/integration.js#L3446-L3489)
  distinguishes a citation ID, each item's URIs and locator, and the last rendered text.
  [Refresh](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/xpcom/integration.js#L938-L945)
  rereads the document. The [style processor](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/xpcom/integration.js#L2306-L2323)
  receives the citations before and after this one and can return changes for several fields.
- The [field update routine](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/xpcom/integration.js#L1389-L1426)
  compares field text with the previous rendering. Keeping an edit can set
  `dontUpdate` on the citation, including a citation containing several items.
  [Reopening it for editing](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/xpcom/integration.js#L3417-L3443)
  warns before clearing that protection. Even this check cannot tell whether the
  author verified page 10 in a replacement edition.

**Paperpile.** In the [Word guide](https://paperpile.com/h/get-started-word/#insert-and-format-citations),
formatting can run on insertion or on request. A page belongs to a cited item.
The [collaboration example](https://paperpile.com/h/get-started-word/#collaborative-writing)
shows **Edit Citation** → **Edit reference**. The pictured menu offers to take
ownership of a collaborator's record or edit it **In this document only**.

The [Google Docs guide](https://paperpile.com/h/get-started-google-docs/#collaborative-writing)
explains a consequence. Cite a library item, let a collaborator correct its local
title, then change its year in the library. According to the guide, the local edit
stops subsequent library updates to that copy. Check the year too. Local edits
never flow back to the library. Formatting can therefore succeed with a different
record from the one the writer just corrected. A [broken identifier](https://paperpile.com/h/troubleshooting-google-docs/)
can instead yield an explicit citation error. Paperpile advises reinserting the
original citation and formatting again.

## Which changes need a new copy?

These are independent examples derived from the REZICS
source at `d09ffd07e7`. The last two cases vary the source returned by the
story's reader, which otherwise returns fixed records.

| Change | What the writer can establish |
| --- | --- |
| Change the hardback's second location to `p. 46` | The matching bibliography can stay identical. Replace the old page in every sentence using that passage. |
| Replace the sole source in a one-row list with the other edition | The [editor](../../../apps/web/src/features/catalogue/cite/editor.tsx) requires checking, changing or clearing the old location. Accepting the same page gives the same marker. Verify the quotation and replace the reference. |
| Correct a missing hardback byline locally | Both hardback passages share the [author list](../product-visits/bibliography.md). The paperback keeps its own credits. The markers stay identical while the bibliography changes. |
| After adding local names, return a newer hardback revision with a public author | [Checking](../../../apps/web/src/features/catalogue/cite/project.ts) flags both hardback rows. Remove the local names to use the public credit and review each affected row. [Export](../../../apps/web/src/features/catalogue/cite/format.ts) waits for all rows, even if only the paperback was wanted for one sentence. |
| Change only a displayed detail at the same revision, with no local authors | In the same visit, the old source object permits comparison. A saved project without a pending review contains no prior display data. On reopening, that comparison is impossible. Compare the earlier bibliography directly. |

The [workspace](../../../apps/web/src/features/catalogue/cite/workspace.tsx) closes
the preview on reorder or after two minutes. The [sentence selection](../../../apps/web/src/features/catalogue/cite/bibliography.tsx)
ends with it. Neither event reaches the manuscript. For a short draft, retain the
previous list and compare numbers, locations and bylines separately. For repeated
revisions across collaborators, use managed fields from the start. Importing
CSL-JSON alone cannot reconnect earlier pastes or recover their locations.

If writers need a comparison within Cite, two explicitly chosen project files
could show which IDs changed numbers, which observed revisions differ and which
locations or local credits were added or removed. That comparison would take
at most 24 rows and no catalogue reads. A project can be saved before export,
and one copied marker can appear in many sentences. Even a complete project
comparison could only suggest what to check. It could never count the remaining
repairs in a manuscript.

**Evidence limits.** Public manuals, illustrations and source inspected on
28 December 2026. The Paperpile Word menu was visible in a guide illustration
at 1280 × 900 and shrank with the page at 390 × 844. These were documentation
views. No plugin, live manuscript or local story was run. The Paperpile setup guides
date from June 2025. The [new Docs plugin](https://paperpile.com/h/google-docs-beta/)
describes a different formatting mechanism. Whether it preserves the same edit
rules needs a two-writer check. Confidence is high in the ambiguity of pasted
numbers. Identifying specific stale occurrences would require evidence tying
each surviving manuscript field to its source, locator and earlier rendering.

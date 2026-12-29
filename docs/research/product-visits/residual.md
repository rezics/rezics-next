# Did the name survive in the handout?

[Current contract](../../capabilities/knowledge/conversations.md#review-a-local-text-file)

**Check the text the recipient will receive.** A writer changes `Mira` to
`Guest` in two turns. That rule leaves `MIRA` in a quotation. Searching the
original also returns the name in a discarded answer and misses the word
`Guest` introduced by the edit. Counting source messages cannot establish
which occurrences remain in the file.

## Where a search ends and an edit begins

- [Acrobat Pro's redaction instructions](https://helpx.adobe.com/uk/acrobat/desktop/protect-documents/redact-pdfs/redact-text.html)
  let a reviewer choose individual results before marking and applying a
  redaction. Hidden information has a separate removal step. Keep the decision
  about what to remove with the reviewer. Dialogue's text file has no PDF
  layers to sanitize. Its original conversation and other exports remain intact.
- [Google Docs' Find and replace guide](https://support.google.com/docs/answer/62754?hl=en)
  separates stepping through matches and matching case from replacing one
  instance or every instance. In Dialogue, start with case variants visible.
  A reviewer looking for the surviving spelling should be able to narrow the
  search without changing the meaning of an existing literal rule.
- [CodeMirror Search 6.5.10](https://github.com/codemirror/search/blob/6.5.10/src/search.ts)
  ([MIT](https://github.com/codemirror/search/blob/6.5.10/LICENSE)) wraps its
  string search, scans backwards in chunks, scrolls to a match and announces
  context. Adopt the keyboard directions, wrap and announcement. The TXT is a
  fixed, bounded string, so a compact index can serve both directions without
  reading a mutable editor again.

These observations come from the public Adobe and Google manuals and the
published CodeMirror source. The walkthrough below uses local Dialogue data.

## Inspect two turns

1. In the [Dialogue example](../../../apps/web/src/stories/content/dialogue.stories.tsx)
   **Transcript Review**, compare the two replies. Choose only #2 and #4.
   Enter `Mira` and `Guest` as a literal replacement. Open **Review TXT**.
   The earlier invitation, concealed words, other reply and follow-up stay out.
2. Find `Mira`. The quote in TXT #1 comes from original #2. Step to the code
   in TXT #2. Its pasted line looks like a third message heading. Both
   `MIRA` and `mira` in the next line still belong to original #4. The fourth
   hit is in a typed URL. A link behind the ledger label has no destination
   in this file. On a phone, use the arrows above the text to reach the URL.
3. Enable **Match case**. The mixed-case query now has no results, even
   though three upper-case occurrences remain. Use **Back** to add a separate
   rule for `MIRA`. Review again and decide whether to keep the lower-case
   code string. The download always contains the full preview.

**When the decision changes.** If `MIRA` is both a person's name and a required
code constant, replacing every instance would corrupt the example. Edit the
quotation in a working copy or omit the turn, then inspect the new file. For
a job that requires independent irreversible marks on an existing PDF, use
the PDF redaction workflow. Finding zero literal matches cannot establish that
a document is anonymous.

# Correct the sentence around an italic name

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#review-a-returned-chapter)

I want a copyeditor to correct “At dawn the *Silver Gull* slipped past the bar.”
The ship’s name should stay italic. My draft also contains a private link and two identical
sentences far apart. I need to choose which correction to keep when the file comes back.

## What other editors make explicit

[Microsoft’s Word guide](https://support.microsoft.com/en-us/word/allow-changes-to-parts-of-a-protected-word-document)
describes restricting editing, granting exceptions to selected regions and finding the next
editable region. That is a useful cue before sending work. A text attachment cannot enforce
those permissions. Studio has to check what actually comes back.

In [ProseMirror model 1.25.4](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/src/fragment.ts)
([MIT](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/LICENSE)), `Fragment.fromArray`
joins adjacent text with matching markup. Our [editor search](../../../packages/editor/src/components/editor-find.tsx)
can also span several runs and use the first match’s marks for a replacement. That works for
an intentional editor command. Applying it to a whole returned sentence could erase italics
or extend them across the rest of the sentence.

## What to send

In the Studio Web fixture, one marked phrase was enough to block a 104-paragraph chapter.
Use **Draft actions → Chapter review copy** for prose corrections. Show the actual
`⟦1 Silver Gull⟧` in the copy and compare the two sides independently. An omitted block still
occupies its numbered line, keeping identical sentences at [2] and [87] distinct. Review
whole paragraphs against the saved chapter, skip a locally changed [2], then apply [87].
Undo is available before typing. Save explicitly and reopen to continue.

This costs some reading fluency and can hide useful context. If the assignment is to rename
the ship, move italics or revise a linked passage, use the reading export for context and
make that change in Studio. A reviewer who needs to choose the formatting boundaries directly
would be better served by a shared rich document with editable regions.

## Which of two identical corrections?

[Writer](https://help.libreoffice.org/latest/en-US/text/shared/01/02230401.html) highlights
the selected change in the document. In a separate dialog, two identical replacements
can leave only paragraph numbers to go on. Which mention of the lamps belongs at the west gate?

In the [Studio exercise](../../../examples/opportunities/README.md#check-two-matching-corrections),
the first change follows the east gate and the second follows the west gate. Seeing
only the first two lines would miss a place name at the end of a long paragraph.
Open **Context in the original review copy** to see where the sentence occurs. Keep
the focus on the correction when moving between changes. A long preceding paragraph
can still be read from its start. Check the saved text here even if a different
suggestion would change the name of that gate. The reader's suggestions may conflict.

If the new draft moved the paragraph, the returned file can no longer establish where
to put the correction. Check the author's [earlier save](../../products/creation/studio.md#check-a-returned-chapter)
separately.

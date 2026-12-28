# What will the first reader receive?

[Current contract](../../../apps/desktop/README.md#save-a-web-export)

A reader needs chapters 12 and 14 with a short exchange about the ending.
Chapter 13 is a reminder to the author. One discarded answer contains a private name.
Check **which words crossed into each saved file** before sending either one.

## Leave a gap in the book

The [novelWriter manuscript guide](https://novelwriter.io/docs/user_interface/manuscript.html)
lets an author preview the included documents. Its [selection rules](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/buildsettings.py#L441-L493)
can exclude a whole root before considering individual documents. Keep that
workflow for repeat builds with project-wide filters.

For one reading copy, [check the placements](draftdesk.md) in Studio and
leave out the unfinished occurrence. The opening and version notes still
travel with the text. In the saved copy of *The Last Ferry*, chapter 14
followed 12 in both the prose and notes. A second copy of chapters 2–4
had the same outline suffix. Two selections from that outline can even
share a suggested name. Rename them in **Save** and inspect the contents.

## Leave a branch behind

[Open WebUI’s archive](https://docs.openwebui.com/features/chat/chat-export-format/)
preserves a message tree. Its [reader](https://github.com/open-webui/open-webui/blob/v0.6.34/src/lib/components/chat/Messages.svelte#L76-L85)
can trace parents from the current message. A visible path can therefore
look safe while the archive retains another answer.

In [Dialogue’s local review](residual.md), keeping turns 2 and 4 and
replacing three spellings of a name produced a 793-byte `transcript.txt`.
The spoiler was omitted. A typed URL remained. Choosing TXT in the editor’s
format menu instead kept all five turns in `conversation.txt`, including
the discarded answer, spoiler and model. Use the excerpt for a reader
after checking the words. Keep the editable JSON private for later work.

## Confirm the handoff

In an isolated Linux Electron session with synthetic records, all three
original download requests ended without a chooser. After [matching each
writer to its page](../../../apps/desktop/src/export-page.ts), cancelling
the manuscript wrote zero bytes. Retrying saved the exact 5,391-byte preview.
The chapter range and both conversation files also matched their writers.
The Book list, a full conversation request from the guest entry and an
expired click produced no chooser. Keep the review open until the file is
on disk. This visit covered local delivery. It used no live account or
publication and sent no file to another reader.

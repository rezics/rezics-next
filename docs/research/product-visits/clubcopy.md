# Keep my question when the club changes the assignment

[Current contract](../../capabilities/library/collections.md#preparing-for-one-reading)

Keep a preparation file for **one meeting**. A reader with twelve saved
meetings can take the thirteenth draft to another browser without clearing
a slot first. A calendar event still carries the public assignment alone.
If a host asks everyone to circulate dates, send the calendar file.

## Where the decision changes

Two entries have the same title, January 12 deadline and Chapter 2 label.
I finished one and made a note about the pilot. The organizer moves the first
entry to January 8 and changes the second to an interlude on January 14.
I still want my original question, even if I have typed a new one. A backup
of the current form alone would pair the new assignment with the wrong words.

On the phone, review the earlier saved version, check its chapter and day,
then choose whether to include the question. Move the JSON file yourself.
In the other browser, open it in Lists. Reading the file shows only the copy
you supplied. **Check current reading** looks up one public guide and entry
by their original IDs. It works outside the currently visible calendar dates.
Compare the result before choosing what to save.

The January 8 reading can keep its completion. For the interlude, the old
question may be useful, but finishing Chapter 2 says nothing about finishing
the interlude. Only the question can come across, by choice. If the reader
already has an answer for today's assignment, append a different question
only if both fit. A local progress decision wins. When the host removes the
reading, keep the file readable and stop before saving. An identical title
elsewhere has no bearing on that decision.

## Lessons from other reading and note tools

- [Libby’s Reading Journey](https://help.libbyapp.com/en-us/6151.htm) makes
  notes and highlights exportable after a loan ends. The Highlights spreadsheet
  includes notes. We kept access to the reader’s own saved snapshot after
  withdrawal. A meeting’s date circulates separately, so including the question
  in that file would disclose it to the wrong audience.
- [KOReader’s JSON writer, v2025.10](https://github.com/koreader/koreader/blob/v2025.10/plugins/exporter.koplugin/target/json.lua#L37-L75)
  groups entries under document metadata and can export one document or a set.
  Its document fields include the source path. Here the useful context is the
  exact occurrence and original target. A file path cannot locate a club meeting.
  [AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING)
- [Joplin’s import guide](https://joplinapp.org/help/apps/import_export/)
  explains how ENEX links can require title matching and why repeated titles
  can defeat it. Its JEX format retains rich note metadata for backups.
  Meeting recovery instead checks a constrained record against the current
  public entry. The displayed book title is never a lookup key.

These are public help and source observations. No external account transfer
was exercised. The January example illustrates our design.

## When a file is the wrong tool

A book club using a shared classroom computer needs each reader’s notes to
stay secret from the next person and follow them across every device. Use
a personal notes service with access controls and synchronization for that
job. Anyone with the downloaded file can read it. Anyone using the browser
can see a saved entry, even after sign-out. Sending a correction does not
revoke an earlier file.

# Can a reader move missed questions to a second browser?

[Current contract](../../../apps/web/src/library/continue/study.md#transfer-cards)

**Use a personal transfer file when the same reader is changing browsers.** Bring the
next review and the misses with each question. For an overlapping bookmark, keep the
destination copy unless the reader selects the other version. The next due date cannot
tell us who last edited a question.

## What an import can mean

The public [Anki packaged decks manual](https://docs.ankiweb.net/manual/importing/packaged-decks)
distinguishes a device transfer from studying someone else's deck. A package can carry
learning progress. Since 23.10 an importer can discard that progress or control updates
to existing notes and note types. Combining fields and templates from two note types
can require a full sync. That merge is a different operation from combining two
people's reviews.

In [Anki 25.09's package importer](https://github.com/ankitects/anki/blob/25.09/rslib/src/import_export/package/apkg/import/notes.rs#L331-L354)
(AGPL-3.0-or-later), the target's note GUID map determines whether the importer has
seen a note before. The [update branch](https://github.com/ankitects/anki/blob/25.09/rslib/src/import_export/package/apkg/import/notes.rs#L410-L428)
distinguishes a type conflict, an update and a duplicate. The importer
[preserves modification time](https://github.com/ankitects/anki/blob/25.09/rslib/src/import_export/package/apkg/import/notes.rs#L467-L482)
for successive imports. Study has an exact bookmark identity but no equivalent edit
clock. We can recognize a repeat without ranking divergent copies by age.

[Mnemosyne's card exporter at 325ca05](https://github.com/mnemosyne-proj/mnemosyne/blob/325ca05ff881c55d2d9338fcfea9996fce3b5f4c/mnemosyne/libmnemosyne/file_formats/mnemosyne2_cards.py#L118-L156)
writes facts and cards. Its database merge path carries lapses, repetitions and next
review. Ordinary export resets those fields. The
[import path](https://github.com/mnemosyne-proj/mnemosyne/blob/325ca05ff881c55d2d9338fcfea9996fce3b5f4c/mnemosyne/libmnemosyne/file_formats/mnemosyne2_cards.py#L194-L230)
can show metadata before applying entries. See its
[Affero v3 license with additional naming provision](https://github.com/mnemosyne-proj/mnemosyne/blob/325ca05ff881c55d2d9338fcfea9996fce3b5f4c/mnemosyne/LICENSE).
These observations come from public documentation and source. We did not run
either desktop importer. Neither file format is an input to Study.

## Try two questions that look alike

1. In **Library → Continue → Account bookmarks → Study cards**, miss a question about
   a key. Save the same question against a second publication. Choose **Transfer cards**
   and download the deck. An empty second browser can import both questions under the
   same account, then open **Practice missed cards**. Only the first belongs in that round.
2. Suppose the destination already has a corrected question for the first bookmark,
   due tomorrow. The file copy has two misses and is due in ten minutes. Compare both
   records before choosing. Adding the second card alone preserves the correction.
   Replacing the first also takes the file's shorter interval. Adding two miss counts
   could count the same attempt twice.
3. If the browser closes during the import, choose the file again. A completed save
   turns the same records into matches. Any subsequent local grade shows up as a new
   difference. A withdrawn publication still leaves the question and its schedule.
   Reader checks the original source again before any answer can appear.

## Where the recommendation reverses

A teacher wants thirty students to start on Monday with fresh intervals and a copy
of her own answer text. Her missed cards are irrelevant and her bookmark IDs have
no meaning in their accounts. Anki's package with progress excluded fits this job.
A personal Study file would expose her questions and identifiers, fail the account
check and give the class no right to read any source.

# Can I take a class set to a second browser?

[Current contract](../../../apps/web/src/library/continue/study.md#transfer-a-saved-set)

A learner saves the French and English editions of a question about a key and
one question about a train. A fourth card belongs to a different class.
In the Web Library fixture, downloading the deck and importing it into an
isolated browser restored all four questions. The learner still had to work out
which three belonged to the exam. Two had identical wording.

## What is the unit of transfer?

[Quizlet's import guide](https://help.quizlet.com/hc/en-us/articles/360029977151-Creating-sets-by-importing-content)
describes creating a set from rows of terms and definitions. Each row produces
a card. That fits a vocabulary list a teacher has already prepared. The student
in this example already has the cards and needs their grouping.

[Anki's export guide](https://docs.ankiweb.net/manual/exporting) offers a deck
package, including child decks, with separate choices for scheduling and media.
The [Anki 25.09 importer](https://github.com/ankitects/anki/blob/25.09/rslib/src/import_export/package/apkg/import/notes.rs#L338-L350)
looks up existing notes by GUID. It distinguishes [conflicts, updates and
duplicates](https://github.com/ankitects/anki/blob/25.09/rslib/src/import_export/package/apkg/import/notes.rs#L416-L427)
according to note type and update policy. This is a source reading
(AGPL-3.0-or-later per file header) and public documentation comparison.
No third-party account, app import or file compatibility was tested.

## What can the second browser prove?

Study has one card per exact catalogue, publication revision and private
bookmark. An ID alone would accept a new question at the old bookmark.
Wording alone could pick the English translation in place of the French one.
Comparing both also lets a learner grade the English card this morning and
bring back its class membership tonight without rolling back the grade. A
recreated question with identical wording and key is indistinguishable.

Use a separate set file after transferring any missing cards. From **Library**
open **Continue**, **Account bookmarks**, **Study cards**, **Transfer cards**
and **Transfer a saved set**. An explicit download puts one name, questions,
bookmark references, account ID and removed count in the reader's hands.
The preview shows both versions of a changed question and excludes it from
the selection. Only card transfer can replace it. The learner can
save just the matches under an unused name or review the original card file and
try again. Creation opens the selected cards for due review or practice.
Access to the passage still depends on the current reader and publication.

On a phone, two file pickers with the same JSON filter risk a mix-up. A separate
screen gives the set its own privacy notice, file picker and return to card
transfer. Differences come first even when only the last member of a long
list changed. The deck and its 16-set limit remain the authority. No second
storage area is needed.

## Reopening the class set

In the Web fixture, a second browser first reported three missing cards. After
card import, the class file recovered exactly three of four. With a keyboard
on desktop and touch at phone width, reopening the saved set after a reload
let the learner reveal the French and English passages in order. The transfer
itself requested no passages. A different run kept a newer review on one card.
The same three choices then offered two cards to grade and three to practise.
A change in another tab blocked a stale save.

## When would a package be better?

Suppose a teacher built 80 new vocabulary cards and wants to give a class its
first questions and answers. No learner has the teacher's private bookmarks,
so this transfer cannot match even one card. A portable deck with publishable
content and independent schedules would fit that job. Here sharing a file
would disclose private questions without granting any rights to read answers.
Keep the operation personal and preserve the destination's schedule.

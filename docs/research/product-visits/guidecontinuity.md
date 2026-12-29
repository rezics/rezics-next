# Keep the question with the second visit

[Current contract](../../capabilities/library/guide-adaptation.md#reuse-a-saved-question)

A reader has two visits to Chapter 2 of *The Little Prince* on the same day.
They saved a question about the box in this browser during the second visit.
Their private seminar plan has its own note about showing Lina a drawing.
The curator puts the box first, revises the prompt and adds another visit.
Which question should appear in the winter plan?

## Where course reuse stops

[Moodle course import](https://docs.moodle.org/404/en/Import_course_data)
lets a teacher select activities and resources from another course. Bringing
over a quiz also brings its questions to the question bank. Learner data
stays behind. That distinction matters here. The curator's question is a
prompt for everyone. A reader's question is personal preparation. Selecting
a reading gives no permission to send that preparation anywhere.

[Anki's package importer](https://docs.ankiweb.net/manual/importing/packaged-decks)
separates learning progress from content updates. A learner can leave
scheduling out and control whether an existing note gets updated. Newer
notes can overwrite local text by default. A later timestamp cannot decide
whether Lina's question or the curator's revision matters more.

The [open source Anki importer](https://github.com/ankitects/anki/blob/27e017c7ca6ee763f2a63303931eedfc02a3098b/rslib/src/import_export/package/apkg/import/notes.rs)
(AGPL-3.0-or-later) looks up note GUIDs and checks note type conflicts.
Its examples include the same GUID with a different numeric ID and a
different GUID with the same numeric ID. Apply that distinction at the
level of the reading. Two visits to one resource need separate occurrence
IDs. A matching ID still needs compatible context. No importer code is reused.

## Replay in Lists

1. Open **Prepare Second Reading** under Lists → Collections → Adapt a guide.
   Save a question in **My progress and question**. Check completion too.
2. In the same browser open **Prepared Reading Moved**. Review guide changes.
   Choose both visits and the extra reading. In the preview, original selection
   2 comes first. Its personal note is editable. Only this visit offers the
   saved question. Revealing the curator's prompt is a separate choice.
3. Edit the personal note. Inspect the browser question. Add it to the note,
   undo, and add it again. Return to selection and preview again. Create a
   new private Collection. Reopen it and compare again. Only the box visit
   should carry both lines. The original save still has its own completion.
4. As a counterexample, change the local question in another tab before adding.
   The earlier answer must stay out of the draft. A removed pair, a different
   chapter or a failed comparison must never send the question to a sibling.
   **Guide Hidden While Adding** withdraws the comparison between seeing the
   question and adding it. The source link and readings disappear together.

[The pairing review](guideupdate.md) supplies the old and current relation.
The [browser notebook](clubdesk.md) supplies the answer. The review does
not disclose the destination member ID needed to address a private reading
mark. A rank or a shared book cannot fill that gap. Leave progress alone.

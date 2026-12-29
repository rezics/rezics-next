# Which parts of yesterday’s river survey belong in today’s memo?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

Two observers used the same station at 09:15. One measured current and the
other recorded turbidity. The second report names the observer and links to
a private permit. Tomorrow the station, observer and readings can all change.
A copy of the report would leave three plausible wrong answers in the draft.

**Choose Notes for an individual repeating a short set of questions.** Keep
the original in the journal. Pick the observations to repeat, write the time
of the visit into the report and leave the answers blank. A file with just
the questions also works when there is no report yet. Use a different tool
if the job depends on automatic recurrence or a shared reporting schema.

## What can be reused?

I read the public product guides and the pinned Memos implementation below.
These are documented actions and source observations. I did not use vendor
accounts, install the four products or measure their performance.

- [Craft custom templates](https://support.craft.do/en/write-and-edit/templates)
  can start in Templates settings or come from moving an existing document
  into My Templates. Craft advises making a duplicate first if the original
  should remain a regular document. The space owns that collection. Opening
  a template produces an independent copy, including material such as cards,
  pages and styling. Keep the independence. For field reports, moving the
  original would break the journal trail and reusing all its content would
  still require the observer to clear it.
- [Obsidian Templates](https://help.obsidian.md/plugins/templates) reads a
  chosen folder. An insert command writes at the current or last cursor
  position. Date and time variables can take custom formats, and template
  properties merge into the active note. A text file makes the structure easy
  to carry between visits. Notes uses a single editable local clock value
  and shows the resulting heading before insertion. No property merge,
  cursor insertion into an existing draft or format expression is needed.
- [Notion database templates](https://www.notion.com/help/database-templates)
  appear under New in their database. They can supply properties, content
  and even a recurring creation schedule. The guide specifically warns that
  a populated relation will connect every resulting page to those same
  records. Treat even a valid permit as specific to its observation. In
  Notes, Subject links and inline targets stay behind. The observer can
  choose individual tags again.
- [Memos writing](https://usememos.com/docs/usage/writing-markdown)
  puts simple capture and structured Markdown in one editor. Headings and
  checklists make a short report scannable. Its
  [Web time helper](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/MemoEditor/edit/utils/deriveDefaultCreateTime.ts)
  (commit 09a8745, [MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE))
  combines a chosen local calendar date with the current clock and can
  refresh the clock at save if the default remains untouched. That choice
  matters when entering yesterday’s walk after midnight. In Notes the
  observer controls the heading. The acknowledged creation date determines
  where to find the new entry. Looking at a past day never backdates a save.

## What happens on the second visit?

In the [local Web example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx),
open Templates, go to the second page and compare the two River survey
entries. Their dates and tags agree. The codes distinguish them, and the
field choices identify Current and Turbidity. Go back and choose the second.
Use Station, Depth and Turbidity. Leave Observer and Team A off. The old
measurement and the permit URL have no place in a blank questionnaire.

The [picker](../../../apps/web/src/knowledge/memo-templates.tsx) reuses the
active account list, search and continuation. A private ID copied during
review can retrieve the exact current memo on another visit without walking
pages. It confers no access. A changed source requires a new review, even if
only its tags changed. An interrupted read can be repeated. A hidden passage
anywhere in the body rules out that source. The date and tag list omits
excerpts because an excerpt alone cannot establish which words were hidden.

On a phone the review stays in a sheet. Open the fields in the regular
editor, type over the first blank and save. To repeat the same questions
independently of the source, download just the selected labels during
review and open that text file next time. This copy has no source identity
or update path. It can outlive the account. Anyone with the file can read
the labels. [Field and read limits](../../../apps/web/src/knowledge/writing.md#start-a-report-with-blank-fields)
bound one review. The example uses a synthetic account and proves no
production latency or external file compatibility.

## When would this choice change?

Suppose the team needs a row every Monday at 08:00, including weeks where
nobody visits the station. Each row must relate to the same equipment record.
Missing observations are counted by comparing scheduled rows with completed
ones. Notion’s repeating database template with an intentional relation
matches that requirement. In Notes an absent report leaves no evidence that
a visit was due, and a typed station name cannot maintain an equipment
relation. Craft is a better fit for a reusable illustrated briefing. Keep
Obsidian for folder-based variables inserted into an existing daily file.

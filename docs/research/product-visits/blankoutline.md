# How much of last week’s briefing belongs in the next one?

[Current contract](../../capabilities/knowledge/objects.md#start-a-blank-outline)

Use a **blank outline** when the only model is a completed briefing. For
example, the reading group wants to choose another passage and invite a
reader. Last week’s choice, the volunteer’s name and a participant’s request
to leave early should stay in last week’s document. Unchecking a copied
checklist would still leave all three answers in a new saved revision.

## What gets reused

I read public product instructions and inspected a pinned open source
implementation on 28 December 2026. I did not use private competitor
accounts or run their clients.

- Craft’s [conversion instructions](https://support.craft.do/en/write-and-edit/templates#convert-an-existing-document-into-a-template)
  use a move and recommend duplicating first to keep the original in place.
  A template can include formatted writing, pages, cards and tables.
  [Starting a document](https://support.craft.do/en/write-and-edit/templates#create-a-new-document-from-a-template)
  makes an independent copy. Inserting into existing writing is a separate
  choice. A reusable master is valuable when someone has already removed
  the answers.
- In Notion the database’s **New** menu offers
  [templates with properties and body content](https://www.notion.com/help/database-templates#create-a-database-template).
  The guide specifically warns that a filled relation can point each new
  entry at the same page. [Repetition](https://www.notion.com/help/database-templates#create-a-repeating-database-template)
  can even create entries on a schedule. The meeting recurs, but the linked
  reading might change each week.
- Joplin’s [MIT-licensed Templates plugin](https://github.com/joplin/plugin-templates/blob/9ce8016e472c21ea6ff41ab1b46cd45f45a9884d/LICENSE)
  [parses a selected template](https://github.com/joplin/plugin-templates/blob/9ce8016e472c21ea6ff41ab1b46cd45f45a9884d/src/index.ts#L59-L69)
  before dispatching the [insert or create action](https://github.com/joplin/plugin-templates/blob/9ce8016e472c21ea6ff41ab1b46cd45f45a9884d/src/actions.ts#L14-L77).
  Insertion can resolve a placeholder to the current note ID. Creation
  chooses a template folder or falls back to the selected folder, creates
  the note and can use the new ID. The actions can also apply tags. This
  separation is useful. Folder defaults and automatic relationships would
  be hard to review in a one-off reuse of private answers.

## The decision in Notes

In the Web fixture, ordinary [section copy](extractpage.md) kept the checked
tasks and their text. That is useful for moving forward with a survey.
For the weekly meeting the writer can instead inspect a heading and its
subsections, choose exact phrases, then write new answers **before** the
first save. The chooser makes even the parent heading opt-in. The task
“Who will read? Sam volunteered.” yields “Who will read?” with an empty
response. A heading like “Sam’s concerns” still names someone. Only the
writer can decide to leave that branch out or start from another heading.

The draft shows the original as the proposed parent in its owner’s
notebook. Creation requires an unshared destination. Opening the receipt
continues in the regular document editor. The original can separately
receive a live reference, with its own review and save. There is no template
registry, recurrence, implicit relation or synchronization with the original.

**When a clean master wins.** Suppose the facilitator maintains a blank
agenda with three paragraphs of instructions and a reference to the same
reading guide each week. A heading and task outline would lose the
instructions and the guide. Use [single-document copy](../../capabilities/knowledge/references.md#copy-and-portable-export)
for that prepared master, or copy the entire eligible section for plain
instructions. Neither path should be used to strip private answers.

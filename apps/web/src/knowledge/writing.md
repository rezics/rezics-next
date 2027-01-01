# Navigate a notebook and write a document

[Knowledge](README.md)

Opening a notebook should leave the writer in control of one draft. Keep outline pages
and commands with Knowledge. [Shell](../shell/README.md#current-workspace-navigation)
places the navigation beside the canvas or in the phone menu.

## Capture a memo

The account menu opens Notes. A personal account with memo access can write immediately,
even without Search or any notebooks. Only bare `/knowledge/new` shares this composer.
[Validate the whole address](create-intent.ts) before selecting the notebook chooser,
an anchored note or an existing placement. An incomplete handoff must never start a memo.

[The workspace](memo-workspace.tsx) owns one native Text editor, the observed head and an
in-memory pending command. An uncertain write retries its frozen input with the original
credential and key. A receipt retires that command. A failed read of the acknowledged memo
can retry only the read. Later typing and the losing side of a conflict remain local until the
writer explicitly resolves them. Changing owner, session, CSRF token, locale or memo admission
retires the private visit.

[Ask assistant](../../../../docs/products/platform/agent-handoff.md#revise-part-of-a-draft)
reviews only the selected wording. The mounted editor owns coordinates, formatting
and Undo. Applying changes follows the same draft, save and device rules as typing.

On a narrow Notes workspace, choose **Tools** for group tags, device copies,
import and export, or help. Templates and Connect remain by the editor.
In Recent, open a memo to see its exact capture time. Keep calendar dates for
similar excerpts, date filters, imports and Journal. Trash shows the restore
deadline with the time zone beside each choice.

The [timeline and history](memo-list.tsx) replace one 20-row page and retain at most eight prior
cursors. Row 21 takes a second explicit request. Selecting a memo or revision checks one exact
body and resolves up to 16 currently disclosed links together. Hidden slots remain removable by
position. No page, target list or draft enters route state, persistent storage or shared query data.
[Memo stories](../stories/content/knowledge/knowledge-memos.stories.tsx) exercise the installed
entry using an in-memory account. See [Knowledge workspaces](../../../../docs/capabilities/knowledge/README.md)
for native ownership and deletion.

A capture, restoration or group of saved imports can introduce results before
the current search cursor. Start again with the applied filters for that list.
Do this once per acknowledged group. Keep the current window for edits and
read retries. Inside Journal, refresh the selected day for imports. On exit,
return to the chosen archive page and search its skipped windows again.

### Start a private memo from Connect

In Notes or on bare `/knowledge/new`, an account that can create memos can use
**Paste from Connect** without a notebook. The compact toolbar labels the action
**Connect**. Paste the complete **Copy Markdown**
preview from a clip or a [Reading note](../../../browser-extension/README.md#reading-note).
[Choose passages](#write-from-connect) by occurrence across sources. The same review
keeps the pasted order, citations and positions. A withheld name stays **Source 3**
if that is what the third source supplied. Opt in separately to each annotation
and full source URL. Check the words themselves for private links.

**Preview draft** shows the number of selected sources and the writing.
**Open in editor** starts a fresh, untitled Text memo from those exact words.
The [projection](connect-clips.ts) must round-trip as plain text and fit the
2 MiB snapshot limit. Markdown and addresses remain literal. No source lookup,
Subject link, notebook permission or write occurs on confirmation.

With unsaved work, confirm **Set aside draft and open memo** to keep that work
[on this page](#pause-a-draft). The [composer](memo-workspace.tsx) keeps its
tags, pin and edit position with the prior draft. A clean editor leaves an
existing paused draft alone. With both slots occupied, save the open memo or
resolve the paused draft first. Finish any pending save or readback before
switching. Edit the new text, **Save**, then **Continue writing** to resume.

[Compare clipping workflows and repeat the interrupted save](../../../../docs/research/product-visits/clipsmemo.md).

### Pause a draft

[Set aside](memo-pause.tsx) holds one extra validated snapshot in the
admitted workspace. A local selection still consults the other departure
guards. A route change or reload protects both drafts. The return record
holds no writing. Unmounting the workspace ends recovery.

Switching exchanges the active writing and the paused draft in one UI
action. Carry the edit baseline, last edit position, tag input, selected
tags, pin and template or revision context. While conversion is pending,
wait for a snapshot. Keep resolved links and command bindings out of the
slot. A new draft requires no memo read, even after a failed reference lookup. Resuming an edit opens its text
immediately, then reads the original memo once. Disable Save until the
version and revision agree or the writer resolves a conflict. A missing
original uses the existing explicit detachment decision. An uncertain
write stays in the active editor until the exact retry settles.

Use **PauseDraft** in the [memo stories](../stories/content/knowledge/knowledge-memos.stories.tsx).
After the refusal, set aside the draft and try the switchman. Resume after
the interrupted read. Switch with an unsaved edit to the pilot memo and
save both in order. Set aside another edit and open the rose to retire
the signed-in visit. Compare **LostResponse** with a draft already set
aside. [Interruption study](../../../../docs/research/product-visits/memoreturn.md)

### Keep a copy during an interrupted save

Offer [plain text](memo-draft-copy.tsx) in the interrupted editor for
each writable draft independently. The current source is the latest
completed editor snapshot, never the submitted body or a server reply.
Exclude a pending conversion and an unchanged acknowledged version.
The paused source remains available even while switching is locked.
Neither source requires the list, archive or a fresh network request.

Review one source at a time and require a separate reveal for spoilers.
[Delivery](memo-visitor-delivery.tsx) shares the guest writer's manual
selection, clipboard and explicit download. Only the guest flow has a
departure confirmation. The signed-in copy cannot settle a command,
change the dirty state or bypass a departure decision. The workspace
owner and current operation check govern the review. A file the writer
already took is outside that lifetime.

In **BlockedDrafts**, save with another draft set aside. The first
retry fails too. Type after submission, inspect each source and retry.
After the receipt, retry the read and save the later typing separately.
In **CaptureOnly**, switch accounts during review with Alt+Shift+U.
See [the interrupted copy example](../../../../docs/research/product-visits/draftcopy.md).

## Journal in Notes

The [Journal](memo-journal.tsx) requires list and search. Open it from the
active personal timeline or start on the local day at `/knowledge?view=journal`.
Keep the short return tied to the current history entry so a fresh link opens
today. Selecting a day leaves the single editor intact. A new memo always uses
the server's creation time. Copying an open, clean memo uses the reviewed Text
snapshot in a fresh draft and requires create access. Only an explicit save
creates a new identity. A revision keeps the original capture date.

[Local dates](memo-days.ts) use two local midnights converted separately to
instants. A day can last 23 or 25 hours. Use the same boundaries for range
filters. The half-open interval includes each boundary memo exactly once,
using the effective capture time, including a reviewed import date. Keep one
prior archive position under the current Journal position in the same
[short return](memo-return.ts). Clear the day's text search on date changes.

**Read cost.** A day may contain 21 entries and the previous occupied day
may be years away. Walking recent pages misses both cases at the first limit.
The native [search](../../../../services/kernel/src/content/memos/search.ts)
seeks in the active owner's capture index. To go earlier, seek descending
strictly before the start. To go later, seek ascending from the exclusive end.
Ask for one row plus native lookahead. Open the resulting day with a separate
20-row page. Stop on a match or the end. A day text search can follow up to
eight windows inside the same date, pausing between reads when hidden or
offline. Keep the next unread window when paused. A failed seek leaves the
day in place.
Only an empty, complete seek establishes the end. There is no background scan,
month total or inferred absence from a partial page.

### Find a month

The [month grid](memo-month.tsx) uses the same authority as the seven-day strip.
Changing the visible month leaves the selected day, its query and the editor
alone. Skipping to a month with notes seeks beyond the entire displayed month
and moves the grid to the month of the nearest capture. Choose a different
date to open its first page. Selecting the current date keeps its search.
Keep the grid mounted when reviewing a week.

Use the [count projection](../../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo)
once per displayed month, including today and excluding future dates. UTC
labels preserve the weekday of a skipped date. Omit that day's empty interval.
Keep counts independent of search, excerpts and pagination. Display 20+ for
the capped value. Discard responses for a prior month, revision or owner.
Compare the selected date with the first unfiltered day page. A partial
or filtered page can also disprove a smaller count. Retire the conflicting
snapshot and read that month once more while visible, without changing
the list. Offer a list refresh if the new projection still contradicts it.
Neither a failed read nor a filtered page establishes an empty month.
See [the calendar comparison](../../../../docs/research/product-visits/datemap.md).

### Start a report with blank fields

At `/knowledge?view=templates` a visitor gets the [starter library](memo-starter-library.tsx)
in a clean editor. The visit has no account reader. In a signed-in workspace,
[Templates](memo-templates.tsx) requires create access. Show the starter
library and personal source picker inline until the writer starts a draft.
The workspace button offers the same choices in a dialog.
A local file needs no account read. A saved source requires read, the picker
also needs list and filters require search. Keep private IDs out of addresses.
Only explicit copy places an ID on the clipboard. A later exact lookup reads
the current active memo under the current owner. Use the
[existing windows](README.md#find-and-resume-a-memo) for discovery. Date,
tags and a code for ties distinguish candidates without repeating excerpts.

[Preparation](memo-template.ts) checks the entire saved source with the
[plain text guard](memo-selection.ts). Inspect at selection and recheck on
each delivery against the same ID, version, revision and derived choices.
Request no Subject previews. A later update cannot change a transferred
snapshot. Reject concealed content. For fields, propose short labels before a colon
or full-width colon. Discard values and other prose. Require a choice for
answered fields and every tag. Build fresh Text blocks with the reviewed
local heading and bold labels. The clock is a wall time at minute precision.
Reject skipped times. Repeated times have the same written label. No import
date, pin, markup, link destination or source ID enters the draft.

Row 21 takes another page, while an exact ID needs no list traversal.
Each saved review or delivery costs one current head read, linear in at most
2 MiB. Bound field parsing to 64,000 UTF-16 units. Accept 1–32 labels of
up to 80 Unicode characters each. A UTF-8 .txt file is limited to 16 KiB
and must contain only blank fields. Download writes the selected labels
with `___` blanks, independently of tags and date. Closing drops the review.
Only the clean composer accepts the result. Use its normal save and retry.
[Field report comparison](../../../../docs/research/product-visits/memoform.md)

### Repeat selected tasks

For real task items use the whole-body search guard and the
[outline prompts](blank-outline.ts). A task-bearing memo offers tasks only.
Require 1–64 directly nested items, up to six visible levels. Refuse lost
context such as a list inside a quote. Keep the first visible line through
a question mark or before a colon, normalize spaces and reject empty labels,
invisible controls or labels over 160 UTF-16 units. Leave every choice off.
Number occurrences in document order. Clearing a parent clears descendants.
Recheck the source before building fresh unchecked tasks under the heading.
Keep this draft distinct from blank fields during pause and resume. No task
file or automatic recurrence. [Daily rounds](../../../../docs/research/product-visits/freshlist.md)

### Review a week

The [weekly review](memo-week-review.tsx) adds read and create to the Journal
prerequisites. The selected day's end and the start six local dates earlier
bound a separate paged search. Changing the query or page keeps the choices.
The day, other filters and short return on the main list stay put. Closing
the sheet, changing the owner or leaving the visit drops the selection.

Choose up to ten memos and **Preview draft**. Open **Choose passages**
and find each entry by its local capture time and first retained line.
The [passage picker](memo-week-passages.tsx) shows the full entry in groups
of 16 passages. Clear the selection to start with none. Keep at least one
passage per entry. A list, quote or code block stays together. **Cancel**
returns to the previous choices. **Apply** updates the preview. Reopen
any entry to change it or use **Edit selection** to remove a whole memo.
See [the two shifts](../../../../docs/research/product-visits/weekcarry.md).

[Preparation](memo-week.ts) checks each current body in effective capture
order with link resolution off. **Open in editor** repeats those checks.
Reject a different identity or capture instant. A changed version needs
a fresh review. Choose passages again for a shortened entry that changed.
A missing or concealed source can be removed. Retrying an interrupted read
writes nothing. The reads are sequential and cannot lock the whole week.

When the result is too long, choose fewer passages before opening it.
Bound the preview including dates and spacing at 64,000 UTF-16 units and
1,000 lines before allocating paragraph IDs. Check the serialized draft
against the 2 MiB memo limit and verify its text matches the preview.

The [weekly projection](memo-week-text.ts) keeps surrounding paragraphs
and records each real task as numbered text. Read the checked state of
each child independently. A path such as 1.1 refers to its parent in that
memo. Label the status at review time, since the capture date need not be
the completion date. Count labels against the same draft limits. Literal
brackets remain prose. Hidden or unsupported material blocks the whole
source, including previews of changed versions. Keep checklist conversion
local to this [weekly account](../../../../docs/research/product-visits/weekchecks.md).

**Plan next week** appears when a chosen memo has open tasks. Finish or
pause any open draft before starting a plan. The
[planner](memo-week-planner.tsx) shows twelve at a time. Use the source
date, first line, task number and parent to distinguish repeated wording.
Select each task yourself, including open children of completed parents.
Add your own focus for the next seven dates after the reviewed week.
**Preview draft** shows exactly which tasks will become independent
checkboxes. **Edit selection** keeps your writing. **Back to memos**
lets you change sources. Discarding the plan clears these choices.

[Composition](memo-week-plan.ts) groups the full text of each selected
task and its own continuation lines by original capture time. It gives
each a fresh unchecked box. Parent and child tasks are separate choices.
Surrounding notes stay in the source. The same visibility, size and
version checks apply. If a source changes, review its latest version.
Choices from that source clear while the others and your focus remain.
**Open in editor** lets you edit, check and save a new private memo today.
The date range in the title schedules nothing. Completing a copy leaves
the original untouched. See [the planning decision](../../../../docs/research/product-visits/weekplan.md).

The writer can review while a draft is open. Only a clean, available editor
can take the copy. Transfer creates no save, tag, pin, import date or link.
See the [seven-day comparison](../../../../docs/research/product-visits/journal.md)
for the case that needs both a second page and a change of clock.

### Design evidence

Public source and help reviewed on 2026-12-27. These observations describe
the published material. They do not establish live app behavior or timing.

- Memos [CalendarView](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/CalendarView.tsx)
  puts day detail beside the calendar on wide screens and below it on phones.
  The [month reader](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/useMonthMemos.ts)
  drains 500-item pages before building [daily summaries](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/dayModel.ts).
  Its [activity calendar](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/ActivityCalendar/MonthCalendar.tsx)
  uses short weekday captions and full spoken dates.
  [MIT licence](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE).
  We keep day choice close to entries and offer a compact seven-day strip. Reading
  every memo to show a month would make opening one day depend on unrelated
  writing. Private coordinates stay out of URLs. Memos can also
  [derive a capture time](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/edit/utils/deriveDefaultCreateTime.ts)
  from the selected day. We reserve original dates for reviewed imports so
  browsing last year cannot silently backdate a new thought.
- Obsidian [Daily notes](https://help.obsidian.md/plugins/daily-notes) opens
  or creates today's file and can seed it with a template. We keep direct
  access to today and let a writer reuse an existing entry as a starting
  point. One file per day would combine independent revision histories and
  automatically creating it would turn a visit into a write.
- Craft [Daily notes](https://support.craft.do/en/plan-and-do/daily-notes)
  distinguishes applying a template once from setting one for every day.
  Its [Calendar](https://support.craft.do/en/plan-and-do/calendar) can also
  show events and scheduled tasks. We borrow the one-time choice for repeated
  writing. Copying a memo sets no future default and needs no calendar access.

## From notebook discovery to writing

In a notebook page using Blocks, choose **Video** or type `/video` to [cite a work or an exact cut](../../../../docs/products/knowledge/cite.md#cite-a-video-passage).
The picker sends only the search or selected work needed for that action. It never uses page text
as a query. Reopening a draft and previewing a private page make no video lookup. Public readers
can open the cited work after disclosure. Text-only pages and private memos keep their existing profile.

Use **Your notebooks** for the directory at `/knowledge?view=notebooks` and links back to it.
The Notes product link opens `/knowledge`. In Notes and the directory, **New private note**
opens `/knowledge/new?destination=notebook` with the private editor ready for writing.
Only filing prepares a command. An existing notebook supplies its own Subject. A new one
needs an explicit Subject selection. Keep the same editor mounted while the location changes.
The directory offers creation under its existing grants and shows supplied titles in native order.
Show the creation day for matching titles and a short reference when the day matches too.
Notebook details gives the exact creation time and a copyable notebook ID for any row.
Filtering the directory by Subject uses
the same authorized notebook query as the Subject page. Each choice starts at the first page, retires the previous
cursor and clears rows from the previous disclosure scope. Choosing a page keeps the current rows and position visible
until the replacement arrives. A refusal removes the rows and dates. A denied Subject can be cleared to request the
unfiltered directory.
The Subject page keeps its fixed scope and places the private note action next to the public notes heading.
Guests see the same action. Sign-in returns to creation for that Subject and any exact public citation.
Copying returns to the cited publication. Neither return submits a command or reads private data before admission.
The notebook picker in creation lists the writer’s notebooks. Choosing an existing notebook or selecting a
notebook starts the corresponding bounded read. Confirming placement leaves a compact destination summary above
the draft. Changing it preserves the writing. The picker and directory share the same
[notebook comparison](notebook-identity.tsx). Carry the same display label through the destination and copy review.
Labels stay separate from the exact placement and notebook operands. Structural identifiers and the
duplicate body preview are disclosures. Restore keeps the admitted title through retry and receipt,
scoped to the current visit. The title never replaces the original file, digest or request binding.

### Create a note in the right notebook

New private note in an open notebook uses `rootNotebookId` alone. A fresh owner metadata read supplies its title
and Subject. A matching root outline supplies the structure revision, even for an empty notebook. A conflict
requires another read and confirmation. Neither root nor child coordinates travel through sign-in.

A Book reader can open `/knowledge/new` with a URL-encoded `chapter` and optional public `subjectId`. Only
the reader's relative [exact chapter address](../books/reader/address.ts) can pass through topic selection and
sign-in. Child placement and chapter handoffs are separate. The author can reopen the chapter without leaving
the draft. Authors can also paste the reader’s same-site chapter link when adding a source.
Insert chapter link appends an ordinary hyperlink to that exact version after explicit selection.
The chapter is neither a managed Knowledge revision nor a passage selection. Never include a private bookmark,
position, return cursor or excerpt. Readers of a saved or published note can see the inserted link and the Book
reader checks access on opening it. Starting text is available only before the writer adds a title or content.

A notebook starts with its admitted title when available, the collaborator's role when applicable and its outline.
An acknowledged rename updates that visit's heading. A reader can follow document links and explore children.
The adjacent add action requires a permitted placement and opens the exact child creation route. Indentation stops
growing after four levels so both controls fit the phone and the rail. Collaboration has its own owner admission.
Closing the collaborator list clears its account selection and returns focus to its opener. A review or uncertain
change must be resolved first. Rename, trash, backup and restore live under Manage notebook. Structure commands and
history remain a separate disclosure. Move review names the note, old and new paths and position.
Placement identifiers remain in details for checking duplicate titles. A confirmed move offers a fresh outline read.

### Import a linked folder

Offer [folder review](folder-import.tsx) on the owner outline with metadata, lifecycle access,
document creation and private reading. Read a fresh destination and use the
unshared condition and expected structure on every creation. Pause and exact retry
belong to this visit. For another visit, [check the private record](folder-recovery.ts)
against the chosen source, fresh heads and current outline. Require actual parent
membership before reuse. Recheck after each batch of up to 32 pages. A record
never supplies a credential, replay key or permission to edit an existing page.

For [changed Markdown files](../../../../docs/research/product-visits/folderchanges.md),
require a receipt and a current unshared destination. Only the [comparison](folder-comparison.tsx)
reads out the saved paragraphs. Check the path and ancestors again on entry and before
opening the existing editor. Never turn a changed page into a verified link target
or include it in bulk selection. Copy only the requested local passage. A separate
copy still goes through selection and confirmation.

For an edited page, check the exact earlier [owner revision](reference-read.ts)
only on request, once before showing the destination and again before opening
it. Require its original title and full digest to match the recorded literal
paragraphs. A managed link added during import changes the full digest and
prevents this shortcut. Require an unpublished page. Recheck its current
head against the outline and the version seen in this review. Show its
actual title and identifiers.
Keep edited results separate from comparisons and reusable destinations.
The ordinary editor reads again under its own access rules.

See [return and cost decisions](../../../../docs/research/product-visits/vaultreturn.md)
and [source limits](../../../../docs/research/product-visits/vaultimport.md).
[Backup restore](../../../../docs/capabilities/knowledge/references.md#restore-authoring-files)
has separate grants and a different file format.

### Save an unfiled page as a memo

In **New private note**, write before choosing a notebook. With private memo
creation access, choose **Save as private memo**, check the complete copy
and choose **Save**. The title becomes the first heading. No Subject is required.
The [page review](first-page-memo.tsx) uses the current personal account.
**Open in Notes** reads the saved memo when read access is available. From
there, **Write in a notebook** can bring the whole memo onto a new page.
Give that page its own title when filing it.

The [conversion](first-page-blocks.ts) keeps the formatting, task states and
canonical Reader chapter links that survive the return trip. It accepts a
complete Text memo of up to 2 MiB with the page’s default language and licence.
Keep the draft open if references, extra Subjects, hidden content, other links
or special blocks prevent the transfer. Choose a notebook or keep a supported
[draft file](#finish-an-unfiled-page-later) instead.

If the save is unconfirmed, **Retry this save** repeats only the reviewed
version in this visit. Check Recent memos before starting again after a reload.
The receipt covers that version alone. New typing stays on this page.
**Save a new copy** creates a separate memo. To change the original, edit it
in Notes. See the [first save visit](../../../../docs/research/product-visits/firstsave.md).

### Finish an unfiled page later

The [first-page editor](first-page-recovery.tsx) can offer a [local file](first-page-file.ts)
only at the explicit notebook start. Follow the [current visit boundary](../../../../docs/capabilities/knowledge/objects.md)
and keep the unsaved warning. No background retention, tab transfer or browser cache.
An existing page has a separate [changes file](history-recovery.md#keep-unsaved-writing).

The writer explicitly chooses the unencrypted JSON file. It holds the account ID,
time, title, Blocks snapshot, language, licence, additional Subject IDs and checked
reference manifest. Exclude notebook placement, source receipts, session state and
commands. Use the same reader for both directions. Require matching account, a
closed shape, valid document and reference pairs, at most 2 MiB, 20,000 nodes,
depth 64 and 256 labelled web or mail links. Keep the href only. Reject media,
mentions and extensions other than registered references. No partial transfer.

The review shows inert text. Include hidden text, private IDs and link destinations
only with approval. Require the original untouched editor object and a live owner.
Apply once into the new draft, then review the destination and save separately.
Changing tabs or opening another file cannot update the working draft. See the
[recovery visit](../../../../docs/research/product-visits/unfinishedpage.md).

### Write from a saved memo

**Write in a notebook** starts from a saved memo with no open changes or paused draft.
The [current visit](memo-passage.ts) retains its identity, revision and version across one
deliberate navigation to the unfiled editor. Match both browser entry keys. On return, reopen
the current memo through Notes. Leaving the visit, changing admission or reloading drops
the shortcut. No source data enters the URL or browser history.

**Review this memo** starts a whole-memo preview. A blank start offers **Add memos**.
The [selection](first-page-memos.tsx) holds up to ten receipts across pages. Read only
those heads before preview and confirm the same revisions again before insertion.
[Rebuild the blocks](first-page-blocks.ts) with new IDs. The full text-profile walk admits
visible headings, formatting and task state. Keep only canonical public Reader chapter
addresses. Omit other link targets and leave source metadata behind. Reject a concealed
or unsupported source, even if the excerpt was safe. Measure the selected blocks and
the combined page before one append transaction. Undo leaves the first-save condition
in place. Recheck owner metadata if a destination is already chosen. Otherwise the
[unfiled draft](../../../../docs/research/product-visits/firstpage.md) has no binding.
Always require an unshared notebook, confirmed location and independent **Save** for
this start. A notebook already created stays in the directory after a location change.

For a plain excerpt after choosing the destination, **Use a saved memo** on an empty page
opens the active timeline. Select a passage or all the text. Check the preview, notebook,
parent and Subject before **Insert into draft**.

Once writing has begun, choose **Add a memo passage** beside the save action.
The draft can start with typed text, a template, a chapter link, a reference or an imported
page. A Markdown start still needs **Confirm location** first. The same action can add another
passage after a memo start. If a memo handoff is active and the writer typed before opening it,
the first review still opens that exact memo. Otherwise the picker opens the active list.
The picker remembers its applied filters and bounded page position while mounted. It reads the
page again on reopening. Only the last memo ID marks a repeated choice. Returning still follows
the original visit. Allow identical text and repeated selections. Check each head at review and
confirmation. Cancel discards the selection. A changed or missing source needs a new review.

For **Add to end of draft**, check the size of the combined snapshot. Submit only the new blocks
through the shared editor's `appendBlocksRef` against the reviewed body. The mounted editor owns
the insertion and undo. Keep the title, intervening edits, references, selection and placement.
A pending editor, unconfirmed
destination or unresolved save blocks passage insertion. Keep the blank start and
[repeat passage flow](../../../../docs/research/product-visits/assemble.md) independent of a
[first append to existing writing](../../../../docs/research/product-visits/firstpassage.md).

The first plain passage append to a new note also requires owner metadata access. Before inserting, recheck notebook ID,
title, Subject and current unshared state. With outline access, check the parent and structure
revision again against one page. The source must still match after this read. A failed check
leaves the original draft and save conditions alone. After a successful editor transaction,
retain the confirmed location and require an unshared first save. Keep this condition through
undo, because redo can restore the passage. The last memo ID marks reuse, never consent.

The [picker](memo-insert.tsx) reuses the active timeline and its admitted filters. It requests no
memo data until opened. The [reader](memo-source.ts) checks the current session and permissions
for one page or one active head at a time. Both selection and confirmation read the current
digest-checked memo without resolving links. Match its identity, version and revision to the receipt.
A newer, trashed or unavailable memo cannot silently substitute a different passage. Only the
confirmed plain text enters the editor, with fresh block IDs. No clipboard, saved handoff, URL
or automatic write connects the draft and memo. The memo, links, organization and history stay intact.

Inspect the [full source](memo-selection.ts) before offering a range. Keep literal text and line
breaks, dropping formatting and link targets. Decline a whole source with concealed text, mentions,
annotations, task state or other elements that plain text cannot faithfully represent. Even an
unsupported last paragraph after the excerpt matters. Work is linear in one admitted 2 MiB memo
and one selection. A single code block can contain enough newlines to expand beyond the notebook
limit. Bound that expansion before creating paragraphs, then measure the complete normalized
result and refuse oversized selections without truncation.

The [editor](private-page.tsx) keeps the first-save condition through edits and changes of location.
A list of collaborators can go stale without any structure change. Only the native insertion can
check for grants at commit. A shared notebook blocks this save and leaves the editable draft in
place. An unknown outcome retries the same guarded command and key. A receipt confirms the
audience at insertion only. Anyone subsequently granted notebook access may read the saved note.
Ordinary new notes and unguarded revisions follow the existing [collaboration rules](../../../../docs/capabilities/knowledge/access.md).
[Mounted examples](../stories/content/knowledge/knowledge-memo-insert.stories.tsx) include
duplicate copies, a changed or deleted source, an intervening grant and a lost response.

### Add to a saved note

In a personal Blocks document, choose **Add a memo passage** beside **Save revision**.
Select the exact range in the saved memo. Check the words, notebook, saved page and any
edited title. **Add to end of draft** leaves earlier edits, references and the memo alone.
The [reader](memo-source.ts) needs current memo list and read access, private document
read, revise and owner metadata admission. Search remains separate. A collaboration
editor cannot start this transfer. [Why the second occurrence matters](../../../../docs/research/product-visits/appendmemo.md)

Before appending, read the notebook metadata and the exact private head once each.
Check the notebook, title, Subject, placement, structure revision, document revision
and digest. Refuse an installed grant. Check the active memo again and append through
the mounted editor only if the reviewed draft is still current. Undo removes that
edit. Redo can restore it, so the private save condition stays with the visit.

**Save revision** and the editor shortcut now open the same
[destination review](revision-destination.tsx). Check the current page and proposed title.
Only confirmation sends the [guarded revision](../../../../docs/capabilities/knowledge/access.md#revise-in-an-unshared-notebook).
If another session shares the notebook after review, keep the draft. Resolve access before
trying again. For a changed destination or head, reread and review the saved version
before another save. An uncertain reply keeps the frozen request and key for exact retry.
Later saves in this visit still require review, including after a memo-based first save,
a conflict or a [recovery file](history-recovery.md#keep-unsaved-writing). A new visit to
a saved note starts ordinary editing. Sharing later can expose the saved passage.

### Write from Connect

[Copy a reviewed clip](../../../../docs/products/applications/connect.md#start-a-notebook-note)
or a Reading note in Connect. Open **Paste from Connect** in a personal notebook.
Use **Choose passages** and compare the positions of repeated words, then preview
the selection. Closing or changing the destination discards the open review.
The [paste review](connect-insert.tsx) is independent of memo permission.

- A blank new note can take its suggested title from a single source. A custom title stays.
- After typing, or on a saved Blocks page, **Add to end of draft** appends one
  undoable edit. It preserves the title, earlier blocks and reference manifest.
  Check the combined size before dispatch. [Why append at the end](../../../../docs/research/product-visits/appendclip.md)
- For an append, recheck owner metadata and the unshared notebook. For a new note
  with outline access also check the parent and structure. For a saved note check
  the current head and exact placement as in [Add to a saved note](#add-to-a-saved-note).
  The editor must still contain the reviewed draft.
- Save separately. Changing location before creation retains the draft and
  requires confirmation again. The protected first save and later revision checks
  in the same visit survive undo and redo. A grant installed after review
  blocks the protected save. Keep the edits and resolve notebook access before retrying.
  Anyone given access later can read the saved writing.

The [reader](connect-clips.ts) accepts the visible Markdown from
[Connect](../../../browser-extension/README.md#prepare-a-clip-export), including
[highlight locations](../../../browser-extension/README.md#highlights).
Treat pasted evidence as unverified text. No clip ID, active link, managed reference,
account read of the source or automatic clipboard access is implied. Choose passages in
source order. Their citation is required. Each pasted source address and individual
annotation starts excluded again. Body text can itself contain addresses.
Deselecting a passage clears its annotation choice. Removing the last selection
from a source clears its address approval.

For an article without numbered highlights, open **Choose excerpts**.
Select text directly or find a literal phrase. Use the arrows to compare occurrences,
then Enter and Shift with the arrow keys to adjust the selection. **Add excerpt**
keeps a range in this step. **Cancel** restores the previous choices.
**Use excerpts** replaces the whole body with the selected words in source
order. Changed excerpts require fresh address and annotation choices.
**Clear excerpts** returns to the unchecked whole text. A Reading note with
Part and Character headings keeps its own passage choices.

The [excerpt step](connect-excerpts.tsx) keeps up to 48 non-overlapping ranges
per body. Search scans that body for case-insensitive literal matches, up to
1,024 UTF-16 units per query. Only start offsets are retained for matches.
Each excerpt uses the original string slice. Its label gives one-based inclusive
positions in the pasted body, counting Unicode code points and line breaks.
These positions cannot resolve a live page. See [the repeated sentence](../../../../docs/research/product-visits/clipwindow.md).

A second paste can contain the same words at a different position. Keep occurrences
independent and flag equal citation text or an exact URL within the review. Never merge
or search the notebook by title. Across pastes cap the review at 32 sources, 1 MiB
and 10,000 lines. Compare each incoming citation and URL with at most 31 earlier
ones. Reject the entire addition on malformed or ambiguous input, including sets with
fenced code, leaving earlier choices intact. Check the [literal snapshot](memo-selection.ts)
against the 2 MiB bound before preview. See the [comparison](../../../../docs/research/product-visits/webinbox.md)
and the [signed-in chooser](../stories/content/knowledge/knowledge-create-entry.stories.tsx).

### Open an admitted document

An admitted document provides a notebook return link in the main canvas even with navigation collapsed. Directory
and notebook links match their exact routes. Keyboard return to an outline marks the selected document as current
and restores focus to the original placement after the page is admitted again. Only this return accepts the
shell's temporary focus on main after the link unmounts. A subsequent Tab, pointer action or move to another
control cancels it. Only an admitted outline takes the shell's workspace rail or phone menu.
The document and its departure guard live above that host.
Opening a branch reads at most twenty placements, with no body prefetch or guessed child count.
An outline refusal leaves the independently admitted draft intact. Read-only collaborators see the body and role.
The same editable heading and writing surface serve new and existing notes. A new note keeps its notebook
and parent above the title. A successful creation rereads the document through its normal gates. If the
account can read the document but cannot revise it, the saved article replaces the form. History and
publication require independent grants. The exact private address is available in document details.
Leaving with unsaved changes or an unresolved command requires a decision. Staying keeps this visit's
draft and any retry. A confirmed save cannot clear edits made after submission.

Use the [adjacent move controls](../../../../docs/capabilities/creation/editor.md#move-one-step-in-a-notebook-page)
to reorder a passage or checklist inside a draft. The [River survey story](../stories/content/knowledge/knowledge-private.stories.tsx)
keeps the submitted page in memory across a return to notebook reading and a fresh editor visit.

### Preview and save a working draft

Writers see the editable title, draft status, preview and save. Local preview uses the current draft, keeps the
editor mounted and makes no revision or publication decision. Pending editor changes and unresolved references
block entry to preview. Returning to editing, closing the phone menu and retrying a branch preserve the draft.
Preview centers the last uniquely identified edited paragraph. Back to editing reveals the last edited text
block and offset in the mounted draft when the editor is ready.
Moving through headings alone does not change that location. A missing or ambiguous block leaves focus on the
toggle. Remounting the draft clears the location.

**Writing in an existing private note.** Autosave starts enabled when the owner can read and revise
the page and its current notebook metadata confirms the same unshared destination. The writer can turn it off,
choose Save now or use the editor save shortcut. Turning it off cancels scheduled work. A request already sent
still resolves. The setting and unsaved work live in the current visit only.

[Autosave](note-autosave.tsx) waits 1.5 seconds after a complete title or body edit. If edits keep arriving,
it saves at the first eligible snapshot after 12 seconds. Composition, pending editor changes,
invalid references, a blank title and open memo, Connect or recovery reviews hold the timer. Each save submits
one immutable whole document with the expected revision, notebook, placement, structure and metadata versions.
The revision command checks those conditions and sharing under lock. A new grant stops automatic saving.
Creation, shared notebooks, collaborator edits, metadata and reference changes retain their manual workflow.
Restores and reconciled drafts require deliberate saving. Protected insertions keep their destination review.
Autosave never uploads a file, selects a publication or changes access.

The title and body stay editable through an ordinary save. The status distinguishes later unsaved work from
the snapshot in flight. Receipt and verification advance the saved version without replacing newer writing
or resetting selection and undo. A later save waits for this read. Leaving the page asks for a decision while the draft
has unsaved changes or a request is pending. A confirmed save releases the guard when no work remains.

The saved history remains independently available. Document actions group saved-source publication, transfer and
lifecycle controls. A collaborator receives no owner actions. Conflicts and uncertain saves pair one message
with the corresponding recovery action. A keyboard reread after a conflict focuses the comparison heading if
the writer has stayed there. Each version leads with its title and body, followed by language, licence,
subjects and the saved revision identity where applicable. Keeping the draft returns to the writing field and
sets the reviewed revision as the base for the next save. It neither merges changes nor saves.
An acknowledged save becomes the baseline for unsaved edits immediately. If verification fails, offer a
reread and keep any later edits. Verification checks the accepted revision without saving again.
The publication gate describes publishing rights. A separate preview refusal leaves any admitted withdrawal
available. The editor shortcuts lead to saved revisions and publication, with a return action at the destination.

The editor admits a head only for the current viewer, notebook and document. A mismatched document during conflict
review leaves the draft intact and allows another read. A matching read shows both versions’ metadata and bodies
before the writer chooses a new base. An uncertain outcome locks further edits and saves while exact retry reuses
the original payload and key. This includes an unavailable response while the save is unresolved. Tell the
writer to keep the page open. Reloading can lose both the draft and the retry key. After creation, retrying
a failed first read keeps the receipt and issues no new creation command.
The [private editor stories](../stories/content/knowledge/knowledge-private.stories.tsx)
exercise these transitions. Knowledge stories use the Web toolbar locale for rendering, links and interactions.
Fixture titles and document bodies stay in their authored language.

## In-place notebook outline

All `KnowledgeNavigationEntry` outline readers share an in-place nested outline with independent
parent-placement pages, More and exact failed-cursor Retry. The private editor declares that outline through
[Shell contextual navigation](../shell/README.md#current-workspace-navigation), retaining one central draft canvas.
Organization commands and structure history remain an explicitly opened secondary panel with their existing
bounded destination reader and immutable command intents. The owned-notebook directory remains replacing.

[Navigation reading](navigation-reading.ts) keeps branch state separate from command
destinations, historical views and the [Book reader](../books/reader/README.md).

An explicit Notebook root action freshly reads root from a returned child/page. The Browse documents
disclosure retains its already revealed branches while hidden; closing the shell phone Menu retires its
mounted outline according to Shell ownership.

A branch keeps supplied order and native placement identity, including repeated document IDs. Expand reads only
the selected parent. More appends to that parent. The outline, replacing directory and private copy destination
[skip empty pages](navigation-window.ts) within four serial reads per group, stopping on the first admitted row,
a terminal page or a failure. Each read has a 15-second deadline. Further reads wait for visibility and connectivity.
Previous never follows an empty earlier page forward. A loop cannot claim an empty collection.
An unavailable read retains revealed siblings and the exact attempted cursor. Collapse lets an issued read
finish without moving focus. Opening it again resumes an interrupted empty continuation only.
Storage is O(revealed rows), with no prefetch, body read or reconstructed whole notebook.
A rejected continuation can restart once under the same filter or copy parent. A changed browsing outline
discards the old branches and reads the original entry parent once. A second change, an expired return,
or a new baseline for a reference or export requires a deliberate restart.
Permission or lifetime retirement removes all branches, private breadcrumb labels and cursors.
Root omits the native parent parameter; children use placement identity. Direct notebook entry starts at
root. Document return lasts at most fifteen minutes in one in-memory slot, then requires explicit Restart.
It stores one supplying frontier, selected document and placement, never rows, and freshly admits that page.
A missing returned placement falls back to the branch boundary for deliberate keyboard return. An
acknowledged move or definite structure conflict also refreshes the browsing outline without replaying
the command or changing the reviewed destination.
Disclosure, continuation and retry do not replace or remount the editor; document links retain its existing dirty
and uncertain-command departure protection. Account, credential, exposure, locale and source replacement retire
all old branch callbacks and pending responses.

An admitted outline row opens the existing private creation page with its exact notebook, document, placement and
supplying structure revision. The creation page rereads the current owner-visible parent and requires destination
review. A structure conflict preserves the draft and requires an explicit reread of the same parent and renewed
review before another create. Placement depth and the current create admission bound which rows expose the action.

The standalone notebook offers rename and trash after current session and operation admission. Rename explicitly
reads the current metadata revision, holds the proposed title and exact command key through uncertain outcomes,
and requires another review after a stale revision. Trash reads one bounded page on open, search, or continuation,
keeps the applied search with the cursor, and links each recoverable root to its existing exact restore journey.
Both panels clear retained private values on visit retirement.

### Find a page and link it

In the notebook route, [Find page](title-search.tsx) searches a
[title prefix across every branch](../../../../docs/capabilities/knowledge/outline.md#find-a-live-page-by-title).
It can take the loaded filter text as a starting prefix. Compare the ancestor path and document ID
even if only one match is visible. A partial page can be empty. Use the offered next page to
continue. Retry repeats the interrupted page. A stale search restarts at the beginning.

[Find text](body-search.tsx) searches [saved page bodies](../../../../docs/capabilities/knowledge/outline.md#find-text-in-saved-pages)
in an owned notebook. It can also start with the filter text. On a same-tab visit, the editor
[resolves the phrase](body-arrival.tsx) against the fresh, unmodified head. The result row
never supplies editable content. Retain the existing Save and departure decisions.

In [Your notebooks](navigation-directory.tsx), [Find text](directory-search.tsx)
starts at the first owned page under the current Subject filter. Require directory,
outline, private read and search admission. The [scan](directory-scan.ts) checks
each directory page before consulting its notebooks. [Returning to the exact group](../../../../docs/research/product-visits/allnotebooks.md)
can reveal that an edited page no longer matches. Keep the next group reachable.

The private return holds the query, revisions, current cursor and up to eight visited cursor
positions for at most 15 minutes. Return to results reads that page again under the current viewer
and notebook access. Keep rows and query out of browser addresses and storage. A change of access
retires the results. The editor sidebar and reference picker retain their local outline filter.

[Notebook links in other editors](../../../../docs/research/reading-and-writing/references.md#how-can-a-writer-check-the-right-page-without-leaving-a-draft)
inform the shared [outline](navigation-page.tsx) in the notebook, shell and [reference picker](reference-local.tsx).
Filter loaded titles uses a local literal substring after NFC normalization and locale-specific lowercasing.
A collapsed branch can contain a match. Temporarily reveal its path and all paths to unfinished pages.
Clearing the filter restores the writer's disclosure choices. A return from a document still uses its exact
supplying page. The filter and candidate bodies never travel in return state.

The first missed case is a sibling on page two with the same title as the final row on page one.
The old picker replaced the first page and could only return to root from a child. Each explicit More
appends the first admitted results in a bounded group to that branch. The [filter](outline-filter.ts) visits the loaded titles
once per change and keeps at most two sets of placement IDs proportional to revealed rows. It reads
no new pages or bodies. Resolving a duplicate still requires deliberate inspection and confirmation.
Try [LinkedNotes](../stories/content/knowledge/knowledge-workspace.stories.tsx) with the failed
continuation under *The promise and its cost*. Look for *Crossing at dusk* before and after Retry.

In an admitted owner draft, Link a note starts with a live document. Add reference also supports
a fixed revision. Keep the outline mounted during review. Recheck the selected revision and digest
before returning the choice to the form. A changed live head requires a new selection. Only Apply
reference edits the draft. Read in this notebook makes an explicit private request, separate from public
inspection. A private response can offer the current editor in a new tab. Close returns to the original
control. Neither reading nor opening the current version changes the reference.

## Notebook navigation orientation

Only a focused keyboard page action or deliberate keyboard return requests orientation.
Pointer actions and ordinary observations preserve the reader's focus. One ephemeral request is cancelled by
focus movement, pointer use, another key, window departure, a superseding request or owner replacement. Embedded
navigation leaves orientation to its caller. More and Retry may orient their own branch result or failure
boundary. Disclosure retains focus on its expanded control. If a refreshed root removes that control,
a pending keyboard request can orient to the reading boundary. Keep a filter being edited mounted and
never move focus back from it. A focus request cannot start a read. The organization-enabled notebook caller shares this ownership while its
commands, history and native producer keep their existing state contracts. Each native page preserves its order and twenty-row bound. A failed read retains its exact address.
An expired return needs a new disclosure.

A return from a notebook consumes its directory position once. Keep the selected ID, the visible page request,
its optional Subject label and any distinguishing date or reference in the [same visit](navigation-return.ts)
for up to 15 minutes. The active outline may also have one document return. Opening a retained row during
a page change returns to the page it came from. A fresh read must admit that page again. The [later notebooks
example](../stories/content/knowledge/knowledge-notebook-directory.stories.tsx) has three journals with the
same name. Filter by The Little Prince, open page 2 and return to the journal ending in 12.

A deliberate document return consumes the saved frontier and selected document once, then makes a
fresh native observation. A matching current result restores the selected link. A missing selection or a
failed/changed reading orients its boundary only while the keyboard request still owns focus. Pointer return restores
the position and selection without orientation. Expired or changed coordinates keep explicit Restart; return stores
no page rows, body, DOM target or private data in persistent storage. StrictMode reattachment preserves the same live
request, while actual unmount and reader, locale, source, selected target or embedding replacement cancel it.

## Check the return

Use the [outline cases](../../tests/knowledge-navigation.test.tsx) for two independent
branches, a sparse page, an exact retry and disclosure focus. In the
[private editor](../../tests/knowledge-private.test.tsx), change a title before navigating.
Check retained edits and departure protection with keyboard and pointer input.
Change the active account while a page is pending and verify that old results
cannot reopen the outline.

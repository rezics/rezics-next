# Arrange chapters and attach languages

[Studio](README.md)

A source can appear in multiple places. Use the occurrence to move a chapter,
the saved source to change its version and an explicit [release selection](release.md)
to make a version readable. Use [bounded editing](outline-editing.md) for a single
change without loading the full outline.

## Native author outline

A Book can start with its own private manuscript opening or an explicitly selected discussion Post. Studio
compares the opening kind, revision and visibility as well as the outline and release heads when it opens the
workspace. An original has no opening Post. Authors edit it and its chapter drafts in the manuscript tools.
The shared outline still offers moves, titles, language associations, removal and release selection. Only a
deliberately chosen Post opens the discussion editor or supplies Post disclosure consent.

A chapter pins either a Book and document or a Thread and Post, plus the revision and SHA-256 digest. Manuscripts
must belong to this Book and cannot use its opening as a chapter. Moving or renaming a chapter preserves all
four operands. Repinning changes only the exact version of the same source. A private save leaves placements
and releases unchanged. An author can reuse the same source in several occurrences and mix both kinds in one Book.

The author publishes the original opening separately before reviewing a chapter release. Review identifies the
selected manuscript versions that will become readable with the release. Publishing a Book leaves reused Posts
at their existing visibility. Each full-outline edit and publication uses the current owner account and
authentication epoch, CSRF protection, expected heads and a stable command key. Studio compares the returned
occurrences and exact source identities with the submitted selection, including on recovery. An unconfirmed
readback keeps the original command available for retry.

Book Studio reads the installed private author outline stream, with one bounded request per page,
including nested and empty parts. It first admits the requested current or exact draft/release revision, then sends
the same catalogue, kind, pinned revision and limit with every opaque continuation. The existing credential-bearing
client retains native session anchors and admission; public release disclosure does not grant author access.

The shared body-free occurrence decoder retains exact chapter targets, parent identities and sibling positions.
Only a completed stream enters `hostedBookStructure`, the common tree model for editing, preview, withdrawal and
publication. Its depth, parent and dense sibling checks also apply to outlines; the stream must match its preorder.
Duplicate identities, malformed or repeated cursors, empty continuing pages, withheld rows and failed later pages
reject the entire read. No prefix becomes an empty or editable tree. An empty terminal outline remains valid.
Command recovery reads the acknowledged exact revision through the same operation. Release verification stays
separate from the draft and still checks the source structure revision.

## Update chapter versions together

After revising several drafts, open **Manuscript overview** and finish loading the lists.
Choose **Update chapter versions** to see every place where the selected text differs
from its saved draft. The number counts positions, so the same chapter may appear twice.

1. Search by title or position. Choose **Compare draft with outline** on the intended
   row. Check the change summary and use **Read both versions** for the full chapters.
2. Check **Use saved draft here** below the comparison. Repeat for up to 20 positions
   across pages and searches. Leave a repeated chapter unchecked to keep that version.
3. Choose **Review updates**. Check the numbers, outline titles, saved versions and
   excerpts. Each excerpt shows the first visible text change when there is one.
   **Change selection** returns to the list with your choices.
4. **Update private outline** saves the selected versions together. **Back to manuscript**
   rereads the lists. Chapter drafts, opening visibility and published chapters stay as
   they were. See [two updates and a deliberate exception](../../../../docs/research/product-visits/draftplacements.md).

The [overview](manuscript-overview.tsx) uses the same complete outline as **Add saved chapters**.
All positions must be visible, including parts, with at most 512 in total. An outline with
512 positions still accepts version changes. For larger or partially hidden outlines,
open a saved draft at the intended position to review one change.

**Main chapter** and **Bonus chapter** identify the [serial role](../../../../services/kernel/src/content/hosted-authoring.md#canonical-draft-initialization)
of a particular occurrence when one is assigned. Two uses of the same chapter can have
different roles. Changing versions, adding chapters, renaming or rearranging the outline
keeps each role with its occurrence, even when the position number changes. A new position starts without
a role. Studio checks the roles again on the saved outline before confirming an edit.

The [review](manuscript-overview-updates.tsx) retains the checked revision pairs and
short excerpts for this visit. The [adapter](hosted-adapter.ts) verifies each prior pin,
rechecks each selected save and submits one conditional private revision. A new draft save
after that check cannot replace the reviewed version. Surviving occurrences keep their
labels, order, source and [language associations](../../../../services/kernel/src/content/hosted-chapter-languages.ts).
Refresh and review again if the draft or outline changed. After an uncertain result, use
**Recover original edit** to retry the exact request and check its receipt.

## Book outline index

Book organization memoizes one index for the loaded structure revision, derived from the existing admitted
`bookTocRows` projection. Two linear passes retain preorder rows, occurrence lookup, ordered child rows and maximum
subtree depth. Rendering, stable sibling/parent moves and nested-removal confirmation use those lookups; release
review builds the same index once to resolve selected exact chapters and retains preorder when freezing the outline.
There are no per-row whole-outline scans. Admission, draft identities, exact revisions, depth/placement limits and
the shared placement fields retain their contracts.

## Direct Book moves

Each occurrence's concise organization disclosure opens central Move to with shared labelled Selects for
Book root or an eligible part and an exact sibling insertion point, including a labelled end-of-list option. Values
are stable occurrence IDs; outline numbering distinguishes repeated titles. Options reuse the current outline index, exclude
the source and descendants, account for the deepest moved descendant, and omit invalid anchors and unchanged
positions. Destination enumeration happens only for an opened move form and visits the indexed child lists once.

Submission resolves the retained identities against the controller's current structure before issuing the existing
organize command. A removed or reparented destination/anchor, newly excessive subtree depth or already completed
move cannot submit a stale form. The form closes on acknowledgment of its submitted version or explicit
cancellation, retains failed choices, and keeps newer local edits when an older command acknowledges. The controller
and hosted adapter continue to own stale/uncertain recovery and conditional native revision writes. Moving a
chapter or whole part subtree makes one draft revision and keeps occurrence IDs, exact Post
versions, release selection and the current publication. Quick moves retain their existing behavior.

## Book placement fields

Book placement composes shared `Field`, `FieldLabel` and shadcn `Select` primitives, following Book catalogue
Search. Controlled `items` supply selected labels before opening; the trigger owns the field ID and saved-document
description. The shared widget owns keyboard navigation, opening and dismissal. Book root is an explicit `null`
choice; every other parent value remains the exact part occurrence ID, with the existing depth filter. Kind stays
`part | chapter`. Placement submission, saved-document checks and publication review retain their existing contracts.
Studio uses the component styles and has no raw-select overrides.

## Book outline language

Every Book organizer label and accessible name follows the current locale through Paraglide, including
placement, quick moves, rename, removal confirmation, pinned versions and structure details. Title-bearing names
and labels use complete messages with arguments; authored titles, occurrence IDs and exact revision operands stay
unchanged. Reuse existing release, direct-move, part and revision messages where their meanings match. Keep the
shared Selects, exact selection, focus, nested moves and explicit removal confirmation unchanged.

## Chapter body-language associations

Open **Chapter body languages** from a chapter’s outline menu. In an original Book, **Chapter drafts** lists
saved chapters in this Book, including unplaced drafts. Choose **Use saved version** on a chapter or on an
earlier version in **Version history**. Studio checks the exact revision and digest with the current author’s
[private manuscript reader](manuscript-contract.md). The opening and documents from other Books are excluded.
For a reused Post, the form takes the clean saved Post or the historical version inspected in Versions.

**Saved chapter languages** shows the titles and exact versions the author can currently inspect. Each page
belongs to the same chapter and draft revision. A page may be empty and still have a continuation. Choosing a
row keeps its language, title and pinned version visible while you browse other pages or choose a replacement.
Neither a row nor a source selection sends a change.

For an original chapter used as an alternative, choose **Inspect version** to read the pinned text directly.
If a newer draft exists, compare the two versions and choose **Use saved version** to propose that exact
newer revision, or open **Version history** for the same document. The translated chapter title stays editable
and survives a change of revision in the same document. Later saves never move the attachment automatically.

Enter the proposed title and choose **Review edit**. Studio checks the author, draft head and the selected
language again, including a code entered by hand. Compare the current title and exact version with the proposed
ones before attaching or replacing. A selected row must still resolve to the same title, default status and
exact target before replacement or removal. Only the unchanged canonical body can declare the default language.

The [language lookup](../../../../services/kernel/src/content/hosted-authoring.md#chapter-body-languages) can
fall back to the canonical chapter when the requested language is absent or inaccessible. Studio warns that
attaching could replace an unseen version. A failed lookup cannot confirm a change. **Review language removal**
requires a matching, disclosed alternative before confirmation. The default stays protected.

If the result is unknown, reopen the language form to inspect the pending action and retry only that command.
When delivery is uncertain the original draft head remains the write precondition. A later draft head cannot
substitute a new command. Saved documents and previous releases stay unchanged.

The Book organizer sends the association through its existing CAS, idempotency and uncertain-command pipeline.
Unknown recovery retains the original version, language, title, default choice and key; native failure preserves
saved Posts. The form also composes the existing exact source-permission control as a separate explicit action.
Its prepared viewer, CSRF boundary, Post-author consent, uncertain replay and revocation stay with the source owner;
Book ownership and a language association grant no source authority. Permission work retires with source/viewer
replacement and does not publish the standalone Post. Binding waits while that consent command is unresolved.
Unsent fields join the organization canvas's departure guard. A stale Book requires reopening its
current draft. The native owner still validates target authority, the current head and every frozen publication.
Native create, revise and direct publication use the canonical ordered representation. Studio exposes no mutable-draft
or public-baseline conversion controls. Ordinary bounded selected-publication preparation, progress and activation
remain explicit author actions; every published selection retains its exact frozen structure and body revisions.

## Interactive chapter choices

Open an original manuscript chapter or an editable Post chapter in a Book. Put the caret in a top-level
paragraph and choose **Insert** → **Reader choice** or type `/choice`. A choice between two sentences
splits the paragraph. An existing selection, list, quote or table cannot be replaced with a choice.

Write each option in the chapter language. Open the next step under the option to choose what follows.

- **Keep reading** continues in this chapter until the next choice. When all options continue, the author
  can allow several selections and set a minimum and maximum.
- **Go to a chapter** jumps to that placement. **Visit a chapter and return** also remembers where to
  resume. At the end of a visit the reader can return to the remaining text.
- **Return or finish** resumes the previous visit immediately, or finishes if there is none.
  **End the story** finishes immediately, including during a visit.

### Pick a destination

Search by title or chapter number. Check the number and part path if the same chapter appears
twice. In a paged outline, choose the next page or revisit an earlier one. **Search later chapters**
scans up to 25 more pages and stops on the first matching page. Repeat to continue. Each lookup
keeps its own position, so checking a previous choice or translation leaves the destination list
where you left it. A destination keeps its placement even when you edit a caption before reaching it.

The [title list](title-pages.tsx) keeps one native page, recent cursor addresses and the
[open parts and chapter count](outline-chapters.ts) at those addresses. A retry resumes at the failed
page. Only captions and selected occurrences are shared across lookups for the same outline revision.
A confirmed root addition stays selected and starts a new list on the saved revision.

In an original Book, choose **Create a chapter** to write a title and opening text. To reuse a
saved manuscript, choose **Use an existing draft** and check its preview. **Add to Book** appends
a private placement immediately and selects it as the destination. Cancelling the choice leaves
that placement in the outline. Retry an uncertain result in the same editor. If the document
was saved but the outline changed, reopen the Book and find the text in **Chapter drafts**.

### Remember a decision

Open **Reply and rules** to write a reply. **Show when** hides an option until its conditions
hold. **Enable when** disables a visible option until its conditions hold. You can explain why.
Every condition in a group must hold. Effects run in the order the selected options appear in
the text, then in their listed order within each option. Flags and counters share names
throughout the story and start at zero.

- Under **After selection**, choose **Flag**, name it “Has the lamp” and choose **Remember**.
  A later option can require “Has the lamp” to be **Yes**. Choose **Forget** when the lamp is lost.
- Choose **Counter** to add to “Trust” or set its value. Reuse a name from this chapter or choose
  **Find in a chapter** to look up a flag or counter elsewhere in the Book.
- Turn on **Remember this option** to test a specific decision later. In the later condition,
  choose **Previous choice**, the numbered chapter and the option. **Chosen** and **Not chosen**
  refer to that placement. [Atlas Studio](../atlas/studio.md#organize-the-journey) can link any
  option, including one without this setting, and lets the author include every placement.

### Write a conditional passage

Choose **Insert** → **Conditional passage** or type `/variant` at the caret. Selecting plain paragraphs first
uses them as the default text. Write each alternative and its conditions. Leave a blank line
between paragraphs. Put the most specific alternative first. The reader sees the first alternative
whose conditions all hold, or the default when none match.

Use **Edit passage** or **Edit choice** to revise, move or remove a block. **Place after** offers the
chapter start and the other top-level blocks. **Copy as new** inserts an independent decision or
passage below the original and gives each option or alternative a fresh identity. To place the
same source twice, use **Use an existing draft** in the destination picker.

### Translate decisions and passages

Open the target language’s working draft or start a new chapter draft. Choose **Translate**,
then the source chapter and language. Studio reads the latest saved manuscript or the exact
authorized Post. Review each [story block](../../../../packages/narrata/src/choice.ts) alongside
its source. Each alternative shows when readers see it. A remembered choice uses the source label
only if it belongs to this chapter placement. **Previous choice** stands in for an unresolved reference.
Look for changed rules, reordered options and **Needs translation**. Compare numbered destinations
when one source appears in several places. The editor uses the current Book revision's loaded
outline pages. If a destination only shows its action, look up the chapter in the destination
picker. Write the missing lines or choose **Use source text**. Confirm any removal of
translated lines.

Apply the entire set of story blocks from any block in the review. The button shows the number of
blocks when there are several. Studio copies their order, destinations, limits, memories, conditions
and effects. Stable option and alternative identities keep existing translations with the right
decisions. Ordinary paragraphs and media keep their order. Check where new blocks landed.
Keep conditional passages in the same order and between the same decisions in each language.
**Undo** restores the working draft in one step.

Save the draft, then [attach its saved version to the chapter language](#chapter-body-language-associations).
Each language keeps its own title, prose, option labels, replies and explanations for unavailable options.

## Draft trials and route inspection

Follow [Play an unpublished chapter](manuscript-workspace.md#play-an-unpublished-chapter) to try
both paths before saving. [TrialHost](narrata-trial-entry.tsx) keeps the editor mounted and loads
the panel on demand. The trial belongs to one editor, owner session, placement and language.
It uses the [reader passage](../narrata/passage.tsx) and shared interpreter. Atlas receives only
decisions on the current path. Trial history, recorded inputs and opening stay in memory. Trials
have no reader save, Library or publication command port.

[DraftSource](narrata-draft.ts) pages the private outline and reads the exact placement, language,
revision and body digest. The server checks the owner and authorization epoch on private reads.
[TrialBook](narrata-trial-session.ts) freezes the outline revision and overlays the working text
only at the active placement. Resume keeps that copy. Replay captures a new one. Changing sessions
or losing the active placement retires the trial. Interrupted reads preserve the last action for
retry. A missing destination points to the source choice.

[Trial routes](../../../../packages/narrata/src/trial.ts) record the entry, ordered placement,
decision and option IDs, expected transitions and destinations. Replay stops at the first difference.
The last observed ending, return or unanswered decision is part of the route, so a choice added
after an ending can change the result even if all the earlier inputs still match. A paused replay
retains the remaining inputs for another attempt. Labels can change freely. **Source details**
shows the route and the failing step. A simulation starts at a decision with supplied values and
stays outside recorded routes and coverage.

**Save playtest report** reviews the actual trial, including a final attempted move to a
missing destination. Working labels are visible only in Studio. [The private JSON file](narrata-report.ts)
contains the Book, language, revision and placement references, an unsaved flag, selected IDs,
expected transitions, the observed stop if reached and up to 500 characters of plain text.
It grants no access. Keep the note free of private prose. The file excludes source, rules,
other options, counters, return stacks, viewer identity and simulations.

**Download JSON** requests a file and leaves the review open. The host can still cancel.
**Download again** rechecks the same private placements before requesting another copy.
Editing the note resets the request message. The note lives only in the open review and
clears on exit. [Report handoff](../../../../docs/research/product-visits/reviewcopy-playtest.md)
covers cancellation and checking the file.

**Open playtest report** checks the file locally against the same Book and language. The
[review](narrata-report-picker.tsx) flags changed revisions, a different working placement and
unsaved copies. Replay starts at the recorded opening with fresh private reads and empty
state. No input can supply an alternate document or executable move. For a single report,
the first difference keeps the remaining inputs available for **Replay after edits**.
A match covers choices and the stop. Lines and counter values can differ. See the
[editor comparison](../../../../docs/research/product-visits/storyreport.md).

**Check reports** compares two to four chosen files in selection order. Each file has its
own note and result, even with duplicate names or routes. A refused file occupies a row
without supplying any input. An addition over four files leaves the list unchanged.
A list holds at most 640 KiB of report input. A check replays at most 512 moves. It uses a fresh
TrialBook and shares only the programs read during that command. Each route starts empty.
An interrupted check can be retried as a whole. A denied read retires the list.

A check leaves recorded routes, the paused trial and automatic coverage alone. **Replay**
opens one result with fresh private reads. **Back to reports** returns to its row.
After correcting the source, reopen **Open playtest report** and choose **Check again**.
Changed draft inputs invalidate the earlier results. The list lives only in this chapter
editor until cleared or retired. Changing the selection resets results. See the
[worked repair](../../../../docs/research/product-visits/storybatch.md).

A report over 160 KiB or 128 moves is refused whole. The ordinary in-editor replay remains
available for longer paths. Download rechecks each distinct visited placement. Replay reads
each reached program once per attempt, then reopens the last frame for the trial. A changed
outcome can request up to two placement headers for the destination comparison. Repeated
visits still take one interpreter move each. Both operations allow cancellation.

Sampling tries recorded routes first within 512 steps. It then explores in deterministic breadth-first
order, up to 24 routes, 32 steps per route and 192 moves in total. Manual replay uses the whole
selected route. A repeated position with different values or a different return stack can lead
somewhere new. The inspector warns about a repeated state only when the checked transitions show
no path from it to an ending. Coverage counts options tried at observed decisions. Incoming links
are checked separately in batches of 20 chapters. A missing incoming link is reported only after
a complete scan of the available placements.

**Choice coverage** in a trial or the inspector compares the current path and recorded inputs
with the automatic sample at the same opening. The [review](narrata-coverage.ts) replays
against the selected draft. A resumed trial keeps its old copy until replay after edits.
Only accepted inputs count as tried. A changed rule or target can leave the rest of a
recorded route unplayed. The [comparison with Twine, ink and ChoiceScript](../../../../docs/research/product-visits/storycoverage.md)
explains why automatic visits alone cannot settle the question.

The unit is an enabled option at a sampled interpreter state. Equal positions with different
counters or return stacks stay separate. An identical state shares its answers on repeat.
The review uses the sampling budgets above and considers at most the latest 512 saved routes
alongside the active path and its original. It indexes the states in returned paths, checks
their options once per distinct playable state and shares the recorded prefix for all answers
there. Hidden and disabled options stay out of the count. Trying every option separately
cannot prove that all combinations work. A limit or an unfinished sample leaves gaps.

The [list](narrata-coverage-view.tsx) shows six cases at a time. Trying an answer replays its
prefix and uses the normal trial selection. For multiple selection, the author finishes
choosing at the decision. Ending routes, blocked choices and repeats can be replayed separately.
A detour keeps the original trial and its report available for return. A stop from the active
report retains its note, destination comparison and full input for replay after edits. Visible
options with identical labels get their position in the prefix for that visit. No additional state
persists outside the chapter editor.

**Check draft routes** in Play draft or the inspector starts a [private scan](narrata-audit.ts).
Check twenty placements, continue in batches or finish the outline. Cancel keeps the completed
reads while the dialog stays open. Retry resumes at the failed read. A gap in the outline or
an unreadable chapter withholds unreachable findings. The [graph](narrata-audit-graph.ts)
ignores conditions and follows possible returns. Two chapters linking only to one another
escape an incoming-link check. Processing all decisions and transitions takes linear time and
space after reading each placement. The separate bounded sample reads only its visited programs
again. It starts at the chosen opening without recorded routes. An unseen rule or an empty
continuation needs review. Neither proves a broken story.

Reveal [findings](narrata-audit-view.tsx) six at a time. Open the exact source or replay to an
observed decision. Editing a local choice keeps its sampled prefix for **Replay after edits**.
Apply the change, replay, choose the repaired option and check again. See the
[Twine and ink comparison](../../../../docs/research/product-visits/routeaudit.md).

[Release diagnostics](gamebook-release-source.tsx) identify the rejected placement and language.
When a prepared selection omits a destination, Studio can recover both chapter titles after Back
by looking up the exact private placements. A removed destination keeps its identifier.
[Source links](narrata-source-address.ts) carry a focus hint. Studio checks access to the placement
and translation before opening the field. Rule comparisons can identify the group, row and field.
[Publication checks](../../../../services/kernel/src/content/hosted-publication.md#gamebook-releases)
govern direct, prepared and single-chapter changes.

### Walk through a new Book

In [Author with no books](https://storybook.rezics.dev/?path=/story/pages-studio-manuscript--empty-author),
create a Book, save a chapter and add it to the outline. Open **Edit outline**, edit that chapter
and insert a choice. Choose **Go to a chapter** and create a destination for the first option.
Leave **Keep reading** on the second. Apply the choice, play both paths, save the chapter and use
**Review outline change** to pin it. Publish the Book opening, select both chapters and choose
the first as the **Gamebook starting chapter**.
[Review and publish](manuscript-workspace.md#opening-visibility-and-publication) the exact versions.
The story keeps this release until reload.

In [NewChapter and Translation](../stories/content/studio/narrata-author.stories.tsx), check which
option a condition remembers after duplicating a choice and after translating it.
The [draft stories](../stories/content/studio/narrata-trial.stories.tsx) also cover two routes through
a shared chapter, a
[delayed opening](https://storybook.rezics.dev/?path=/story/connected-studio-narrata-trial--delayed-opening)
at the third placement, an interrupted read, a blocked return, an unlinked appendix, a loop and a
bilingual release with an omitted destination and a changed rule.

## Check the outline

Compare [the full outline](../../tests/studio-hosted-outline.test.ts),
[one page](../../tests/studio-hosted-outline-window.test.ts) and
[manuscript ownership](../../tests/studio-hosted-manuscript.test.tsx). Exercise nested
moves, duplicate source occurrences, depth refusal and edited languages. Open a released
chapter before and after a private move and compare the public identity and bytes.

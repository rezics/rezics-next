# Knowledge interface

Use this guide for private memos, notebooks and the public document reader.
[Knowledge workspaces](../../../../docs/capabilities/knowledge/README.md) owns what can be
created, shared and published. The current reader still needs access to the exact
document. Membership alone cannot supply a head, and saving a draft cannot replace
a published revision.

For local review after download, [compare visitor links](../../../../examples/opportunities/exports/README.md#check-episode-links)
or [check a notebook ZIP and compare repeated source exports](../../../../examples/opportunities/exports/README.md#inspect-markdown-before-leaving).
These commands reuse the Web file readers and need no account.

| When the person wants to… | Web guide | Start in code |
| --- | --- | --- |
| Check a private file batch | [Worksheets](../../../../examples/opportunities/worksheets.md) | [File adapter](../../scripts/worksheets.ts) and [operations](../../scripts/worksheets/index.ts) |
| Write before signing in | [Try Notes](../../../../docs/products/personal/knowledge.md#try-notes-before-signing-in) | [Visitor](memo-visitor.tsx) and [shared editor](memo-composer.tsx) |
| Write or reopen a private memo | [Capture a memo](writing.md#capture-a-memo) | [Account entry](memo-route.tsx) and [workspace](memo-workspace.tsx) |
| Resume a named table or open a private file | [Research table](../../../../docs/capabilities/knowledge/research-table.md) and [account access](../../../../services/kernel/src/content/knowledge-contract.md#named-research-tables) | [Table and board](table/workspace.tsx), [account controls](table-account.ts) and [shared format](../../../../packages/definitions/src/research-table.ts) |
| Find a notebook, expand a branch or continue a draft | [Navigation and writing](writing.md) | [Notebook outline](navigation-page.tsx) and [private editor](private-page.tsx) |
| Read, cite or reuse an exact public passage | [Publication and references](public-reading.md) | [Publication panel](publication-panel.tsx) and [copy visit](transfer-visit.ts) |
| Compare revisions, repair a reference or restore a subtree | [History and recovery](history-recovery.md) | [Revision reads](history.ts) and [lifecycle controller](lifecycle-controller.ts) |

## Keep a visitor's note

Only the bare Notes entry offers a temporary editor to a confirmed signed-out
reader. The [composer](memo-composer.tsx) shares the same text editor, modes and
shortcuts with private writing. The [visitor](memo-visitor.tsx) starts with one
draft in memory and receives no account operations. A page exit, session change
or language change retires that visit. Keep the sign-in return address free of
draft content, identifiers and transfer state.

**Keep in this browser** opts just this memo into [local storage and automatic saves](memo-portability.md#browser-memos).
Open **This browser** to read the local list. A member must also open it
explicitly. The [account review](memo-device-import.tsx) can create selected private
copies under the current reader's grants. Removal of a copied original requires
a separate confirmation and a matching local version.

[Keep a copy](memo-portability.md#keep-a-visitors-note) checks the actual UTF-8
Text JSON or TXT through the local import reader before enabling download.
Link destinations need a separate choice on export and import. A blocked delivery
leaves the complete file contents selectable. Only the writer can confirm they kept a
copy. The next unsaved edit renews the departure warning. In the [Visitor
story](../stories/content/knowledge/knowledge-memos.stories.tsx), keep two memos
with the same first line. In the signed-in Recent story review just one and open
the new private copy.

## Find and resume a memo

[Notes](../../../../docs/products/personal/knowledge.md) opens at `/knowledge`.
[Admission](memo-route.tsx) mounts the workspace under the reader observation,
session revision, language and operation permissions. A short [return](memo-return.ts)
within this session can recall each list's cursor trail, active filters and the
last memo ID. Keep these coordinates in memory for at most 15 minutes after
departure. Reopen with a fresh read. Drafts, bodies, responses and commands
never travel in a link or return record.

The [Notes sidebar](memo-navigation.tsx) and phone menu use the same workspace.
**My tasks** (`/knowledge?view=tasks`) combines [checklists](memo-tasks.tsx)
from current private memos. It keeps a line’s position, mark and source version
so a check, undo or jump reaches the right occurrence. The separate **Tasks**
filter narrows ordinary memo results.

### Saved views

Choose **Save view** after applying filters. The [view manager](memo-views.tsx)
names and orders [account searches](../../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
within the current admission. Read the list outside the query cache. Commit
the list against its observed version. A conflict or lost reply reads the same
list once. An observed match never proves delivery. Preserve exact retry while
the result is unknown. Retry a failed comparison without resending the change.
Review a single edit on the fresh list by ID, preserving independent renames,
filters and ordering. Recheck normalized names and capacity. Competing edits,
missing identities and separated move targets cannot be overwritten. Choosing
a shortcut starts a new search at the first window.
[Compare opening the morning round](../../../../docs/research/product-visits/inkhome.md).

### Search and filters

The [list](memo-list.tsx) serves the main timeline, saved revisions and embedded
pickers. Only the main active timeline registers [private search](memo-finder.tsx)
in the header. Unfiltered reads use the ordinary list. Filtered reads use
`knowledge_memo.search` with criteria in the request body. Follow the returned
cursor unchanged even on an empty page. Restart when changing filters.

Candidate 129 can be the first match. The [timeline](memo-window.ts) groups
up to eight sequential [Kernel windows](../../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo)
per text search or intersection of tag, pin and checklist filters. Stop on the first hit page, interruption,
budget or end. At most 1,024 candidates and 32 MiB of folded comparisons per
group. Larger memos can fill the byte budget earlier. The walk remains linear for sparse
phrases. The page trail keeps group starts. Pause, retry and edits keep the
current window and prior progress within that group. Only a null continuation
ends the walk. A fresh search includes edits to already checked memos.

[Show match](memo-match.tsx) reads one current body without Subject previews
per request. Check the selected revision and version, reject concealed or
unsupported text, then keep only a short passage. Opening reads again.
Only reveal an exact editable range on the same head. In the
[field notes story](../stories/content/knowledge/knowledge-memo-find.stories.tsx)
search for “kingfisher” and compare both endings after the interruption.
[Retrieval comparison](../../../../docs/research/product-visits/memofind.md)

Use **Tasks** in the active finder to change one criterion. The [reader](memo.ts)
checks that the returned counts are possible and that each summary belongs in
the requested status. Hide counts with hidden excerpts. A write reads the
filtered group again. On an exhausted first group the shortcut to completed
checklists keeps every other criterion. [Try the two North bank reports](../stories/content/knowledge/knowledge-memos.stories.tsx)
and [the last unchecked item](../../../../docs/research/product-visits/checklist.md).

The main timeline and composer share [tag choices](memo-tag-choices.tsx)
under search admission. Only the normalized prefix and last page boundary
go to [tag lookup](../../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo).
Validate increasing folded keys, discard late replies, and retry a failed
page at its original boundary. The tag picker has its own short page trail.
On the searchable timeline, each label has its own action beside the
excerpt. The excerpt opens a memo. A label changes only the exact tag.
Keep label actions out of the dated journal, Trash, revisions and embedded
selection rows. A phrase, tag or local date range can be removed individually.
[Compare entry and return in Memos, flomo and Craft](../../../../ref/web/memo-entry.md).
Adding just a tag to a search keeps one prior list position for removal.

[Also tagged](../../../../docs/research/product-visits/twolabels.md) requires a second
distinct exact label on the active timeline. Only saving a view retains this choice across sessions.
Strip it before the native search and compare the normalized lowercase key
against up to 12 tags on each of at most 20 admitted summaries per window.
Apply it before stopping on hits, within the same eight-window and byte limits.
Removing the second tag restores the prior single-tag page if all other
criteria still agree. Clearing the first removes both. A different row tag
starts a single-tag search. Keep the draft intact throughout.

A typed prefix in the composer needs an explicit choice or addition before
Save. Without search, manual organization remains available. The notebook
picker and import preview never request suggestions.

Save [tags and pins](memo-organization.tsx) with the current version precondition.
Omit unchanged fields, especially the body on an organization-only write. An
acknowledged command followed by failed readback offers a read retry. An
uncertain command keeps its original intent and key. Opening an earlier revision
copies only the text into a clean editor until the writer explicitly saves it.

On a stale write, [review both changes](memo-conflict.tsx) against the last
shared version. [Reconcile](memo-reconcile.ts) only after the writer asks.
Use block identity and the full document for checkboxes. Combine labels
by normalized key and require a choice for incompatible edits or overflow.
Keep an unfinished tag in the input. Applying a proposal updates the local
baseline to the fresh head. Save still checks that version. Keep confirmed
writes and uncertain commands out of this comparison.

Use **Find memos** on a saved Subject link to [follow one original book](../../../../docs/research/product-visits/memotopic.md).
Require list, read and search, a disclosed current slot and a preview matching the released destination.
Show the original ID abbreviation beside the title and in the selection. The [topic](memo-list.tsx)
uses the existing bounded search with an additional private criterion, including when the reader
changes other filters. Keep the selected proof in the mounted workspace only. **Back to list**
restores the previous position and filters. The open editor keeps its draft and ordinary departure
guard. On a stale selection withhold the page and progress. Reopen the saved memo to choose again.
Try Same Title in the [memo stories](../stories/content/knowledge/knowledge-memos.stories.tsx).

[Linked memos](memo-relations.tsx) opens one direction of
[private references](../../../../services/kernel/src/content/knowledge-contract.md#follow-private-memo-references)
from an active saved memo. Require read and search for browsing. Adding also
uses the list and revise operations. Preview one current peer without Subject
lookups. Save edits first, preserve the existing departure guard on open and
send only the reviewed pair or outgoing link ID. A retry reuses the intent.
If a version changed, recheck the open memo and require a new peer selection.
Follow the [two surveys](../../../../docs/research/product-visits/memolinks.md)
in Relations, Relation Retry and Relation Changed.

[Tag memos](memo-tag-batch.tsx) uses list, read and revise admission.
Search adds filters and a fresh destination lookup. Keep at most 20
active summaries in selection order. The open editor keeps its own memo.
[Compute](memo-batch.ts) each replacement on that row's tags. An explicit
save sends at most 20 sequential prepare and revise pairs. On a conflict
or rejection, read one head without Subject previews on request and review
again. A lost reply pauses the group with its original bound intent. Only
an acknowledged retry counts as saved. Never store selection, proposal
or retry in the return coordinate. [Comparison and example](../../../../docs/research/product-visits/tagbatch.md)

[Import and export](memo-portability.md) shares this workspace and reader
lifetime. The [new notebook note](writing.md#write-from-a-saved-memo) and file
selection can request `resolveLinks: false` to skip Subject lookup. Those reads return one empty slot
per omitted link. The notebook editor owns the reviewed insertion and destination.

## First-public mounted journey

Use the [mounted Knowledge journey](../../tests/native/knowledge-journey.host.test.ts)
to follow one private draft to its public reader through installed APIs. From the
repository root, run

```sh
bun apps/web/scripts/check.ts --host tests/native/knowledge-journey.host.test.ts
```

Check the [native publication loop](../../../../services/kernel/test/content/knowledge-first-loop.test.ts)
separately. Compare blocked access, changes after publication and return to the private
document. A successful save cannot establish public visibility.

The [workspace stories](../stories/content/knowledge/knowledge-workspace.stories.tsx) mount the editor, shell outline and
public reader with example notebook data. CollaboratorList checks keyboard return, SharedReadingAndReturn opens a
long title without editor controls, and PreviewAndResume saves a retained draft. Exercise these at phone and desktop
widths alongside the [directory retry](../stories/content/knowledge/knowledge-notebook-directory.stories.tsx)
and [Subject filter](../stories/content/knowledge/knowledge-navigation.stories.tsx).
NestedOutlineDraftAndBranchRecovery follows two placements, retries a failed
continuation in its original branch and checks the unsaved title back in the editor. PublicationReturn reviews a saved
revision, confirms its selection, opens the exact public revision and returns to the originating private document.
These interactions exercise Web components with in-memory operations. The Kernel owns native publication and admission.

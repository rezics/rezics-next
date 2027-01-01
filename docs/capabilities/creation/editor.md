# Editor product

The editor is one reusable product for chapters, knowledge documents, authored catalogue fields and discussions.
It uses Tiptap 3 with the versioned [Document profiles](../../../packages/document/README.md). The research in
[editor experience](../../research/reading-and-writing/editors.md) informs the workflow and settings; the existing licensed
Reactjs Tiptap Editor control adaptation remains the implementation source where applicable. Docmost and Outline
inform complete document workflows; AFFiNE and SiYuan inform user preferences. Source reuse follows the exact-file
licence and notice requirements in [agent conduct](../../development/agent-conduct.md#external-source).
The [source mode and desktop host](editor-source-and-desktop.md) records the lossless Markdown boundary and
local-file acceptance.

## Package and authority

`@rezics/document` owns persisted structure, validation, normalization, profile names, IDs and canonical bytes.
`@rezics/editor` owns the editing instance, commands, controls, selection/history lifetime, preference contract and
settings UI. Its root exports editing, `/reader` exports static reading, `/schema` exports the Tiptap schema bridge,
`/preferences` exports a browser-independent preference model, and `/styles.css` supplies shared typography.
The reader does not instantiate an editor. Editor depends on generic UI primitives and Document; UI does not import
Editor. The pure preference entry has no React, DOM, account or service imports and can be validated by Accounts.

Hosts own identity, authorization, document retrieval, uploads, mention/entity resolution, navigation, saving,
immutable revision history, comparison and publication. They inject capabilities and preserve their existing
conditional/idempotent commands. Account preference storage uses the existing account-preferences resource and
version; there is no editor-specific persistence service or alternate document body store.

Move existing shared editor and reader consumers together, including stories, tests, styles, module ownership and
public type imports. Update story references and preserve native acceptance. Shared controls continue using the
current UI Menu/BottomSheet, localization, target-size and focus conventions. Carry the licensed upstream source,
revision and adaptation notices with the moved files.

## Web authoring interaction reuse

Studio and Knowledge use the installed `PreferredRichTextEditor` for writing, including the editor's Save
shortcut and snapshot admission. Each writer owns save, conflict and publication commands. Studio replays an
unresolved command with the original operands and key. Knowledge keeps the submitted revision and checks the
current head before offering a new save. History metadata, exact comparison bodies and destination authority
remain scoped to the mounted visit.

| Priority | Entry and mounted interaction                                                                                  | Reuse and ownership                                                                                                                                                                                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | `/studio` and its selected draft or Book chapter, and `/knowledge/notebooks/$notebookId/documents/$documentId` | Studio's `StudioVersions` and Knowledge's `KnowledgeHistoryPanel` share Web Editor's keyboard focus for delayed page and comparison actions. Knowledge backlinks and notebook navigation use it too. Each caller supplies its own focus destination and retry coordinate.                                                                |
| 1        | `/studio` account writing, Book organization and chapter editing, and `/knowledge/new` and document editing    | Studio and Knowledge use the Threads authoring departure dialog and its router/browser protection. Studio also protects changes between query-selected workspaces. Studio's draft switch offers its own in-place Save, discard and keep-editing actions.                                                                                 |
| 2        | `/studio?catalogueId=…` Book organizer and `/knowledge/notebooks/$notebookId`                                  | Book structure and release history have an exact-outline inspector with its own paging contract. Knowledge notebook navigation has a one-use document return coordinate and a separate disclosure for organization.                                                                                                                      |
| 2        | `/drafts` and `/boards/$id/new`, including inline discussion editing                                           | Draft inventory and discussion authoring belong to Feed and Discussion. The discussion composer already uses the shared editor and departure boundary. A future history caller supplies its own identity, currentness and focus destination.                                                                                             |
| 2        | Studio publication review and Knowledge publication/history, including conflict recovery                       | Studio's frozen review and Knowledge's current-head and approval flow expose different authority and operands. Their readers use the installed document rendering contracts.                                                                                                                                                             |
| 3        | Published Knowledge `/knowledge/documents/$id`, and catalogue statement, relation and source editors           | Reader and Editions (#09) owns post-publication reading. Catalogue Contribution (#11) owns record editing and source fields. Either can use Web Editor's focus behavior where it has an equivalent private action with a current visit and a visible target. Shared UI (#01) owns general UI exports and the common Storybook catalogue. |

One pending keyboard action owns orientation until another action, focus or pointer movement, a key or scroll
action, window departure, or visit retirement. Pointer activation preserves local focus. A result may take focus
after rendering removes its initiating control. The helper holds one DOM reference. Retry uses the caller's
exact failed request. Studio sends keyboard focus to Retry on a page failure. Knowledge orients the history
heading and keeps Retry reachable in its status boundary.

Studio Version Browsing and Knowledge History recovery stories mount the installed history views. Their
keyboard acceptance exercises an unavailable page, exact Retry and arrival at the admitted version view.

## Complete authoring

Writing, knowledge and compact presets select controls and defaults for their jobs over the same Text/Blocks
profiles. Writing emphasizes continuous input, navigation, search and annotations. Knowledge exposes block and
table operations. Compact input presents a smaller control set. A preset or hidden button never removes a node
required to represent an admitted document. All commands derive availability from the current schema and host
capabilities. Fixed, floating and touch toolbars, slash insertion, block actions, command search and shortcuts use
one command vocabulary and operate on the same editor, selection and undo history.

A reply starts with a single writing field, admitted image insertion, **Aa** and the host's send action.
**Aa** toggles the compact formatting row. **Full editor** opens the writing tools in place, and
**Quick reply** collapses them again. These changes preserve the selection, history, pending uploads and
keyboard shortcuts. They leave saved toolbar preferences unchanged. Writing a new article starts with
the writing tools directly.

Keep document actions together. A full writing page places its save state, preview, history and save
in the header, with a single strip for editing just outside the scrolling page. The host provides
document menus and access to properties. An embedded editor keeps the strip with its field. The writing
area can have a quiet background and a static edge. Focusing the title or body leaves that edge unchanged.
The caret, selection and selected object identify the editing position. Keep visible keyboard focus on
controls, on a focusable read-only document and in forced colors.

The strip fits one row in the space left by the host's controls. In a narrow pane, **Aa** opens
text formats, block styles and history. Quote, Spoiler and Undo stay in the row when they fit.
**Insert** includes available images, tables, dividers and host insertions. In the smallest fields,
these choices move into **Aa** too. Compact replies lead with marks after disclosure.
An embedded field can put the strip below the body inside one boundary. On touch, the whole strip
docks above the keyboard. **Hide keyboard** returns it to its place in the field.
Utility actions fit beside formatting when there is room and move into **More tools** when space is
limited. The popover also offers annotations, block actions, formatting, media controls and block
Markdown. Pinned commands wrap in their own group. Tab visits the available actions and Escape
returns to the draft. **Commands** searches available actions. Selecting text in automatic or floating
mode exposes inline formatting and block conversion when the touch bar is undocked. The writing
surface accepts clicks across its full width while the text keeps the configured line measure.

Alt+F10 enters the contextual or primary toolbar. In quick reply it reaches **Aa** and when toolbars are
hidden it reaches **Commands**. Escape returns from the toolbar to the writing surface. The link shortcut
opens one URL field even with the tools collapsed. An empty or invalid address keeps the field open for
correction. **Remove link** clears the mark. Cancel keeps the text, original selection and link intact.

Where account lookup is available, typing an exact handle after `@` can offer one match. Enter or Tab
accepts it. If no match is available the text stays literal and Tab reaches **Retry lookup**. An empty
result alone cannot establish whether an account exists. Escape keeps the typed text. Slash and mention
choices leave modified keys and input method composition to the editor.

Supported authoring includes headings, lists/tasks, quotations, code, links, emphasis/underline/spoilers, language
and direction, ruby, footnotes, and admitted Blocks tables/media/components. Existing opaque components preserve
their complete payload and fallback when their implementation is unavailable. Unsupported input is reported
without publishing a flattened or partially stripped snapshot. A stored document is never round-tripped through
HTML, Markdown or plain text merely to display a control.

The controls cover all admitted heading levels, authored paragraph/heading alignment, text color/background,
text-emphasis attributes and programming-language metadata on code blocks. These change the existing document
attributes; personal typography remains a separate preference. Reader and editor render the same authored values,
including table-header alignment. Style serialization and rich paste admit only safe property values and cannot
turn an authored value into additional CSS declarations or an unsolicited resource request.

Images show an admitted preview in the working editor where the host has presentation facts; an alt-only
placeholder is not the completed image experience. Image controls edit occurrence alt/title, dimensions and
concealment through the same guarded history. A shared per-occurrence rendering port carries these attributes
and node identity to the host's existing authorized media presentation. It never derives a URL from an opaque ID
or grants access. Newly uploaded local preview state remains visit-owned and outside stored document bytes.
Every existing authoring host supplies the port where its current media contract supports it.

Media and opaque components always expose truthful caption/fallback or unavailable state; they are never invisible
empty leaf elements. Host media insertion/rendering and known component capabilities may be injected without a new
service or wire node. Unknown implementations remain opaque and preserve their original data. Media ingestion,
cropping services and executable user plugins do not become prerequisites for this repair.

Hosts can supply insertion tools and registered renderers for the existing Blocks extension atoms.
Register the picker once to surface it in **Insert** and **Commands**. Put operations on the current
selection in **More tools**. Quick replies retain the same insertion shortcuts while the controls are collapsed. A literal shortcut such as `[[` or
`/subject` stays in the text until a choice replaces its exact range. Account mentions keep their own trigger.
A host can recognize a plain pasted link. Explicit plain-text mode and structured clipboard input keep their
existing behavior. Inline components inherit the surrounding spoiler. The reader waits for disclosure before
mounting the interactive host, including inside footnotes. A table cell, a paragraph containing only the
reference and a reference within prose provide distinct display contexts without rewriting the payload.

Insertion, payload edits and removal go through document validation and undo. Inserting a block leaves a
writing position after it, including in an empty reply. A control bound to a retired editor, occurrence or media
visit cannot change the current draft. Host controls own their internal drag, file paste and keyboard gestures.
Declining a definition or version keeps the authored fallback. The host remains responsible for resolving
current subjects and media, with no retained presentation data in the editor.

A host can read the live Blocks snapshot, insert literal field text or prepare a single insertion at the
current text selection. Preparation binds the editor visit, document and range while a picker resolves.
A changed selection or document declines the edit. Accepted blocks replace the selected text or typed
shortcut together in one undo step, preserving surrounding writing. A selection crossing a cell or list
boundary is ineligible. Separate editors in portaled dialogs keep their own keyboard and input events.

Rich clipboard exchange preserves supported node/mark attributes and opaque version/payload/fallback. Structured
content that cannot be represented is rejected visibly before mutation, or converted only through an explicitly
chosen plain-text paste mode. Sanitization is property-aware and does not silently erase supported formatting.
Editor-owned metadata forms contain submit/Enter so they cannot invoke a host Save or Publish action.

Lists use maintained ProseMirror split/lift/sink/join semantics for Enter, Tab, Shift+Tab and Backspace, including
empty-item exit and nested lists. Task controls change checked state through an ordinary undoable transaction.
Table controls create a chosen size, insert/delete rows and columns, toggle headers, select cells/rows/columns,
merge/split, align and resize. Cell navigation, multi-cell paste and undo use maintained table mechanics. Persist
spans, widths and IDs; enforce Document's expanded-table bound before expansion. Read-only surfaces cannot mutate.
Physical rows fully covered by earlier rowspans may contain no own cells, matching maintained table mechanics.
The complete table still requires a positive rectangular grid with an actual cell and no uncovered or overlapping
positions. This is an additive profile acceptance change; ordinary snapshots retain their meaning.

At a collapsed caret or selection, block actions show their target and support turn-into, move, duplicate and
delete by pointer and keyboard. By default a selection spanning blocks moves or duplicates its contiguous top-level range
as a unit. Moving preserves subtree IDs. Duplicating assigns new IDs and remaps references to definitions
duplicated in the same operation. Deleting the last editable block leaves a valid empty paragraph. ID repair and movement remain in the editor's transaction
pipeline rather than a later destructive normalization.

Ruby controls preserve base text and marks while editing its reading/position. Language/direction controls retain
BCP 47 spelling and support clearing an explicit override. Footnote controls use the already delivered
[reference/definition contract](../../../packages/document/FOOTNOTES.md), support insertion and editing, and never create
unresolved references or nested notes. Panels bind their target to the current editing visit; stale actions cannot
change another selection, document or account.

Find and outline open without shifting the writing surface. Find offers previous and next match, optional search
filters and replacement, plus clear no-match feedback. Whole-word search uses language-aware segmentation for
scripts commonly written without word spacing. Replacement is undoable and preserves marks and non-text nodes.
The command palette searches available actions and shows platform shortcut labels. Outline presents expandable
heading groups, follows the caret and reuses host inspection where supplied. Read-only visits retain document
navigation and omit mutation controls.

The live outline identifies empty headings, openings deeper than H2 and downward jumps of more than one level.
Each finding jumps to the current heading by its stable block ID, including inside a collapsed group. The outline
shows up to 256 findings in document order and reports the total when it exceeds that display bound. These
advisories are available independently of saving and publication review.

### Count a passage

Select text in a chapter or notebook page and open **Outline and statistics**. On a small screen,
look under **More tools**. Compare **Selection** with **Document** for the current editor.
Adjust either end of the selection to update the comparison. To leave out an opening heading,
start at the first paragraph below it. A caret or an object selection shows dashes.

**With spaces** counts every Unicode code point in the text, including headings and punctuation.
**Without spaces** skips whitespace, including tabs and full-width spaces. For example, `雨　音！`
counts as four with spaces and three without. Some emoji and accented letters contain several
code points. Embedded objects, paragraph boundaries and hard break markers add nothing.
Word estimates, reading time and word targets still refer to the document.
For several disjoint ranges in a local text file, [compare both counts with Bun](../../../examples/opportunities/writing.md#compare-counts).

### Arrange sections in a personal note

In the Web notebook editor, open **Outline and statistics → Arrange sections**.
Choose a title to edit its heading, or use the adjacent move button. The parent, level,
current block numbers and opening text distinguish repeated titles. A section starts at
a document-level heading and ends before the next heading of equal or lesser depth.
Nested lists, quotations and deeper sections travel intact. Choose an earlier peer to
move before it or a later peer to move after it. Only peers with the same parent and
level qualify. [Why a whole section?](../../research/product-visits/pagecraft.md)

The quick outline stops at 256 headings. On demand the [section list](../../../packages/editor/src/components/editor-section-range.ts)
walks the mounted draft once, tracking open levels. Search by heading or starting
block number covers that full list and renders twenty results at a time. The scan and
temporary text are bounded by the current document. No other page is read.

Cancel returns to the selection. A move reuses the [block transaction](#move-a-passage-within-the-draft)
and keeps the selection inside the moved section or maps it through the intervening
changes. Narrow a selection that would be split. Reopen after a draft or selection
change. One Undo restores the order. The note still needs saving. Collaborator visits
and host-supplied inspection keep their existing tools.

### Move one step in a notebook page

Use **Move block up** or **Move block down** beside the block picker, or
Alt+Shift+↑ and Alt+Shift+↓. Notebook pages opt in through `adjacentMoves`.
Undo and Redo follow the arrows when they fit. On a narrow phone, open **Aa** for
any history controls that moved off the strip. Existing shortcut assignments and disabled
bindings take precedence.
At a caret or text selection the arrows move the touched top-level blocks,
including an entire quote. Moving a heading alone leaves its body in place.
Use **Arrange sections** to take the body too.

Inside a list the same commands move complete sibling items, including
nested lists and task state. Both ends must belong to the same innermost
list. An edge, a mixed list range or a table cell text selection cannot
move the enclosing container by accident. **Move whole blocks** keeps its
top-level meaning. One Undo reverses one move.

The editor compares the endpoint paths and collects the selected siblings
from the mounted document. Moving one item needs its adjacent sibling and
the two positions, regardless of list length. Native document updates and
snapshot validation can still cost up to the admitted draft size. No
notebook read or write runs on movement. See the [checklist comparison](../../research/product-visits/blockwrite.md).

### Move a passage within the draft

In a private Knowledge document or a Studio chapter, put the caret in a paragraph or select across
several paragraphs. Open **More tools → Block actions → Move whole blocks**. The same action appears
in **Commands** (Ctrl/⌘ Shift K by default) and the selection menu when available. The source numbers
and excerpt describe the whole top-level range. Selecting a line in a list or table moves its container.

Choose the block that should follow the passage, or **Move to end**. Search by text or block number.
The original numbers distinguish repeated excerpts. Positions inside the range and its unchanged
position are omitted. A range covering the entire document cannot move. Escape cancels. One Undo
restores the prior order. Either way the writer returns to the editor with the selection direction
intact. The host retains the draft, save decision and return route.

The first move across two siblings otherwise takes two commands and two undo steps. The chooser
reads the mounted document on demand and filters in document order, rendering up to 20 destinations
per page. Search work and temporary text are bounded by that draft. No sibling chapter or notebook
is loaded. A changed document, selection or editing visit invalidates the destination. One transaction
moves the original nodes and maps the insertion gap across removal. The existing editor selection
restoration shifts both endpoints by the same distance.

[Craft’s shortcuts](https://support.craft.do/en/introduction/shortcuts) distinguish adjacent moves,
boundary moves and a destination command. [Notion’s guide](https://www.notion.com/help/keyboard-shortcuts)
describes one action menu for selected blocks and keyboard movement. [BlockNote’s API](https://www.blocknotejs.org/docs/reference/editor/manipulating-content)
distinguishes moving a named block from moving a selection. Its [movement implementation](https://github.com/TypeCellOS/BlockNote/blob/3675d75ce0d1de2ad709d58a40746cee26360bae/packages/core/src/api/blockManipulation/commands/moveBlocks/moveBlocks.ts)
tracks text and cell endpoints separately and handles node selections. REZICS keeps adjacent actions
and uses a searchable destination for longer moves. A pair of boundary shortcuts would miss a landing
between passages. Cross-document moves would require two save authorities and recovery across both
drafts. The chooser stays within one undo history and uses the existing command preferences.

### Bounded bulk text execution

Bulk replacement retains the maintained native steps, maps and history semantics. It must not retain a complete
intermediate document per match, coarsen unchanged positions into a paragraph replacement, or impose a logical
match-count cap. The measured ordinary transaction construction exceeds 6 GiB for 100,000 admitted single-character
matches; merely limiting decorations or hiding Replace all does not repair this class.

Adopt a private, version-pinned compact transaction adapter for proven monotone, closed inline-text replacements.
It records native steps/maps, materializes prefix documents lazily with bounded internal retention, caches exact
inversions for their owned step/prefix, and joins final text once per resulting mark run. Native step prototypes,
serialization, mapping, merging and foreign-prefix inversion remain correct. This is an owned execution path,
not a replacement for arbitrary ProseMirror transactions or a new document format. Unknown, structural or mixed
operations retain the maintained verified path; their identity-repair processing cannot be suppressed.

The existing history commands and visit-bound browser history-input handlers use the same bounded construction
for undo/redo. No global EditorState prototype mutation, custom StepMap, collapsed mirror identity or rewritten
history branch is adopted. Prefix observations must preserve immutable Node/Fragment values and document/selection
identity rules. Resolve virtual prefixes without retaining a native resolution cache for every prefix, and expose
a real final document to the live editor. Explicit selection restoration preserves direction, bookmark and stored
marks; it is part of the owned command rather than an invisible flag equivalence claim.

Owned history evaluation may index native map sequences to skip only provably untouched contiguous segments.
Native StepMaps, mirror identities and leaf recovery/deletion results remain unchanged. The index is an exact
private Mappable evaluator, not a new map representation. It must honor inverted input ranges, slice boundaries,
append/copy-on-write views and the actual mirror-array identity; unknown or unindexable cases use native evaluation.
The reached remap CPU failure and differential requirements are recorded in
[native mapping research](../../research/reading-and-writing/position-mapping.md).

Only a factory-proven topology/ID-preserving whole append batch may bypass redundant UniqueID step replay. Mixed
or unknown batches follow normal identity repair. Content/profile validation and outgoing snapshot limits always
remain active. Check encoded output expansion before allocation/dispatch, and validate the complete result. Clear
transient find decorations before mapping a bulk edit, then rebuild them against the admitted result.

The implementation must establish native differential equivalence for step JSON, prefix contents, inversions,
maps/deletion flags, selection, bookmarks, mixed fallback and partial non-history edits. Real dispatch, history
application, undo and redo must meet measured memory/interaction bounds on dense, spaced and near-ceiling content.
Forward construction alone does not satisfy this contract. The comparison and proof obligations are recorded in
[bulk text research](../../research/reading-and-writing/bulk-text.md).

## User preferences

The portable preference model contains sparse overrides over documented preset defaults. It validates closed
fields and bounded numeric/string/array values. Presentation choices include sans/serif/mono/custom font, text size,
line spacing, writing width, fixed/floating/automatic/hidden toolbar and outline visibility. Input choices include
Markdown shortcuts, spellchecking, sanitized-rich versus plain-text paste and URL conversion. Command choices
include pinned/hidden controls and their order, plus custom bindings for supported commands. The settings UI offers
search, explanations, immediate preview, visible save/error state and restore defaults.

Account defaults synchronize through the existing account preference API. The caller may apply device/session
overrides; it must distinguish them visibly from synchronized preferences. Signed-out use stays device-local.
Account or editing-visit replacement retires pending preference work and clears private account state before the
replacement commits. Account patch/reset, shared-version conflict, no-op and retry use the existing preference
command and receipt semantics. Reset removes the editor overrides, not other preference domains.

Private typography and control layout do not alter authored document bytes. Authored heading, alignment and
emphasis remain document content. Hiding an insertion action retains the corresponding parsing/rendering schema.
Changing a preference preserves the editing instance, selection, undo history and unsaved work, including a pending
validated snapshot. Input rules and keymaps read current settings without recreating the document. Shortcut UI
identifies conflicts and reserved/platform input chords and restores defaults. Composition events must reach the
native input method without command interception.

## Integration and recovery

The editor publishes only validated snapshots and distinguishes pending work from raw local recovery data.
Before leaving a draft, a host can flush a pending edit through the same validation path as Save.
Composition, invalid content and retired visits cannot acknowledge a new snapshot. A host cannot submit
a stale acknowledged snapshot while a newer edit is pending. Save state distinguishes dirty, saving,
saved, failed, conflicted and uncertain results where its existing producer supports them. An uncertain save retries
the same command. Revision restore produces an explicit new draft through the host; editing and preview do not
publish. Existing hosted-book and account-draft publication reviews remain independent.

Uploads retain the current visit and insertion position. Choosing an unsupported file keeps the image dialog
and description available for correction. The default upload row groups recovery actions by filename,
distinguishes transfer from insertion and can return the author to the target. Keyboard retry or dismissal
returns to the current draft. Hosts can supply their own upload presentation through the same actions.
Multiple mounted editors have independent menus, targets, uploads, locale, editable state and history.
On retirement, late callbacks cannot mutate or focus the replacement. Controls remain keyboard reachable,
restore focus to the owning editor, and respect touch safe areas, the virtual keyboard and RTL placement.

## Acceptance

Completion requires the product outcomes below on the integrated candidate, with exact check results and rendered
evidence. Implementation, source integration, build and functional acceptance remain distinct. Existing public
scope still governs collaboration, computation and publication; a complete editor does not require a new team
collaboration service or a paginated office suite.

1. The independent package is consumed by all existing editor/reader surfaces without a UI/editor dependency cycle;
   editing imports do not enter the static reader path. Existing document/footnote round trips retain their meaning.
2. An author enters a representative chapter, uses formatting, find/replace, command search and outline, changes
   typography, and undoes/redoes without losing selection or content. Chinese/Japanese native composition, deletion
   and Enter work while shortcuts are enabled and disabled; synthetic composed text alone is not this proof.
3. Native list/task and table journeys cover the operations above, including rectangular selection, merged cells,
   paste, resizing and undo. Existing unit IDs survive edits/moves; new/duplicated units receive new IDs. Text and
   read-only profiles expose only valid operations.
4. Ruby, language/direction, spoilers and footnotes can be created, edited, removed and read again. Non-target text,
   formatting, references and extension payloads survive. Stale panel submissions have no effect.
5. Pointer and keyboard block movement/duplication/deletion work for nested content and the final block. Empty,
   populated, selection, no-match, unavailable and invalid-operation states are accessible and understandable.
6. Preferences apply during an unsaved edit without resetting history. Account save/readback, conflict, no-op,
   reset, retry and account replacement hold through the real preference API. Device/session overrides and their
   reset are distinct; hidden controls do not strip stored content.
7. Existing Studio, knowledge, catalogue and discussion hosts use the shared editor. Representative real-host
   journeys prove snapshot pending/error, save/conflict/recovery, revision comparison/restore and explicit
   publication using the current native producers. A component fixture does not prove those backend outcomes.
8. Desktop and phone, both themes and supported locales cover toolbars, settings, tables, annotations, uploads,
   keyboard navigation and focus restoration. Page identities, console failures, overlays and screenshot evidence
   are inspected. Assistive-technology and real virtual-keyboard limits are reported honestly.
9. Representative chapter sizes and structures have measured typing, selection, paste, search and snapshot costs.
   Work is bounded by the admitted document and table limits; chapter loading never fetches a whole book. A byte
   ceiling or one fast empty document does not establish performance acceptance.

Acceptance lives alongside the editor's focused browser/unit suites, existing document suites, Accounts preference
native suite and the existing Web author/reader journeys. New stories cover complete Writing, Knowledge, Compact,
Settings, Structural editing and Domain annotations journeys, plus their error/read-only/phone states. The package
and account workers name their exact focused commands; integration selects the affected Web and native scenarios.

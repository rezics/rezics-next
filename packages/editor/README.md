# REZICS Editor

`@rezics/editor` owns reusable editing and static reading over `@rezics/document`. The
[editor product contract](../../docs/capabilities/creation/editor.md) defines supported authoring, preferences and acceptance.
Hosts supply document identity, authorization, media, mentions, saving and publication.

## Public entries

- `@rezics/editor`: `RichTextEditor`, labels, props, upload types and mention-source types.
- `@rezics/editor/reader`: `DocumentBody`, reader labels/types, `DocumentSpoiler`, `Prose` and safe URLs.
- Use `DocumentReadingInput<Output>` from `@rezics/editor/reader-input` for snapshots, mentions and an optional
  image renderer. The host chooses the output type.
- `@rezics/editor/schema`: the React-free shared Tiptap extensions and profile selection.
- `@rezics/editor/preferences`: the pure preference model, validation and preset defaults.
- `@rezics/editor/styles.css`: shared reader/editor typography; import after `@rezics/ui/styles.css`.

The static reader never imports the editing entry. Editor depends on UI primitives and Document; UI has no
editor dependency or re-exports. Preference consumers may import the pure leaf without React or browser APIs.

## Place the writing controls

Use the [shared writing controls](../../docs/capabilities/creation/editor.md#complete-authoring) with one
mounted editor per draft. Embedded editors render their controls in place. Full pages pass a stable
`toolbarHost` above the writing surface. Give its container the `rezics-editor` class and keep it
mounted when preview hides the draft. `toolbarStart` and `toolbarEnd` hold document menus and inspector
triggers. Alt+F10 reaches the same controls when the strip is outside the draft.

Set `toolbarPlacement="bottom"` for a field that supplies its own border around the text and controls.
The shared strip measures the available width after host controls. In a narrow pane, **Aa** contains
formatting and history. The complete strip moves above the touch keyboard. Use
**Editor/Writing/Touch Bar → Embedded Writing** to try the same field at both widths.

For local recovery on departure, call `flushSnapshotRef.current?.()` while the editor is mounted.
This publishes pending text through `onChange` synchronously and returns true when the current document
has a validated snapshot. If it returns false, keep the last recoverable copy. The host owns storage
and decides which fields to recover.

Return `EditorExtensionAction` from `renderExtensionTools` for each host picker. Use a stable ID,
localized label, icon and optional shortcut hint. The default group is **Insert**. Set `group="tools"`
for an operation on the current text. The palette and menus share each registered action. Keep the
dialog and its selection with the editing visit so closing a menu cannot discard work. Keep metadata,
version IDs and recovery actions in the host's document controls.

## Find in the open draft

By default, Ctrl/Cmd+F opens **Find and replace** without scrolling the draft. Enter and Shift+Enter move
between occurrences in both directions and wrap at the ends. The arrows do the same.
Find keeps keyboard focus while the editor reveals the selected text. Escape returns to the document.
Reopening Find on a selected occurrence restores its position in the count.

In `Editor/Writing/Presets`, open **Find in a long survey** and search for `beacon`. Compare the first
report with the correction. At the correction, replace one match with `brass beacon`. Find advances
past the inserted text to the next occurrence. Escape and undo to restore the original wording.
Repeat the search in **Find in a read-only survey** at phone width. The first line should be readable
even when the page cannot scroll further up. Replacement controls are absent.

[Why reveal the inline match](../../docs/research/product-visits/revealfind.md) ·
[Shared Find implementation](src/components/editor-find.tsx)

## Count a passage

The [built-in outline](src/components/editor-outline.tsx) compares a text selection or Select All
with the [current document](../../docs/capabilities/creation/editor.md#count-a-passage). A host that supplies its own
inspection keeps that view. The word estimate still uses the document text with separators.

While the outline is open, its deferred document scan records [character totals](src/components/editor-character-counts.ts)
at each text node and every 512 code points. A selection change looks up two ProseMirror positions
by binary search and counts at most 512 code points per endpoint. The index belongs to that document
revision. The comparison clears while edits catch up. Nothing is saved.

## Locate a saved passage

Use `findSnapshotPassages(snapshot, phrase, start, limit)` with an admitted snapshot. Start at zero.
Continue with the returned `next` offset on the same revision until it is null. Matching follows
the editor’s literal, case-insensitive find operation. Excerpts include spoiler text.

Verify the document identity and saved version before passing a passage to the mounted
`editPositionRef`. It selects only the matching text at those coordinates. The separate
`{ blockId, offset }` input restores a caret even if the block has shortened.
[Studio’s chapter search](../../apps/web/src/studio/manuscript-contract.md#find-a-passage-in-saved-chapters)
keeps passages in the author’s current visit.

## Review selected wording

Studio and Notes pass the current controlled snapshot to `passageEditRef`. A caret returns
`missing`, even under a heading. An explicit selection can span up to 20 top-level paragraphs
or headings, 20 text runs and 4,000 UTF-16 units. Each change of block or formatting starts
a new part. The host receives the selected strings with their original spacing. Coordinates,
marks and unselected text stay in the editor. A selection containing links, spoilers, nested
content, embedded nodes, control characters, directional overrides or isolates, or a split
surrogate pair is unsupported. Narrow the selection to ordinary text.

Check `current()` before sharing the selection and reviewing the reply. Pass approved
`{ part, text }` entries to `replace` with unique, one-based part numbers. Omitted parts
retain their wording. Each replacement must include non-whitespace text and the resulting
selection must fit the same limits. The editor checks the editing visit, snapshot,
selection and full document budget before changing the draft. One Undo restores the
original text. The revised passage stays selected for another review. The host retains
its usual save behavior and decides whether this account can act.

## Recheck glossary entries in Notes

In an editable, saved Blocks note, choose **Import glossary** and **Rows with entry IDs**.
Paste tab-separated ID, original and translation columns. An optional reading goes before the
translation. Reuse the same IDs on the next pass, even if two originals are identical.
Preview accepts up to 100 entries and 32 KiB at a time.

**Matches draft** compares the exact original, reading, translation and both language tags
in the open draft. **Differs from draft** shows both versions. **Compare manually in draft**
shows only the pasted term when the ID is ambiguous or its block has other formatting or
structure. Review changes in the editor and preview again after any edit. Only new IDs can be
selected. One undo removes the batch. Saving follows the note’s usual settings.

[Preview and append](src/components/editor-glossary-paste.ts) ·
[Notes labels](../../apps/web/src/knowledge/glossary-copy.ts)

## Inline spoilers

Open [Inline Spoiler in Rich Text Editor](https://storybook.rezics.dev/ui/?path=/story/editor-writing-rich-text-editor--inline-spoiler)
to edit a book review and see the reading preview update. The draft and preview each start with the same phrase
blurred. Click the phrase in either view to reveal it independently. Select text in the draft and choose
**Spoiler** from **Commands** to change the mark. A
[reading example](https://storybook.rezics.dev/ui/?path=/story/editor-reading-document-body--inline-spoiler)
shows the same passage on its own. Focus the phrase and press Enter or Space to reveal it.

In an editable draft, moving the caret into a supplied spoiler also reveals it. New marks stay readable
while you write. The editor keeps the spoiler mark in the document and the temporary blur in the view.
Revealing text leaves the draft and undo history unchanged. Moving a section or block, including
Undo and Redo, keeps each reveal with the unchanged paragraph that owns it. A duplicated paragraph
starts concealed even if the original was revealed. The same applies when a replacement cannot
be matched to a unique, identical block by ID.

`DocumentSpoiler` uses `InlineSpoilerBlur` from `@rezics/ui/inline-spoiler-blur`. Only the localized reveal
button appears while concealed. Activation mounts the passage and moves focus there. Adjacent spoiler-marked
text in a paragraph or heading shares one control across formatting and links. All underlying mark indices
change in one disclosure update. Mentions, footnote references and extensions retain independent controls.

Web sets `allowRehide` on `DocumentBody`. The trailing hide button or Escape within a revealed passage
returns focus to the reveal button. The setting also applies inside footnotes. Supply localized
`revealSpoiler` and `hideSpoiler` labels through `DocumentBody`. The shared package defaults to one-way disclosure.

Use the complete set from `onDisclosureChange` for reading tools. Hiding a mark removes its index. A footnote
appears only while at least one reference is visible, including in detached notes. Hiding its last visible
reference closes the note. Replace `visitKey` or `ReadingDisclosureScope` when changing readers or sources even
if the document content is identical.

## Video in Blocks

Capture `prepareInsertion()` before opening a picker. Insert a Blocks snapshot containing
a [video reference](../document/README.md#video-references). Provide `renderVideo` to
`RichTextEditor` to edit the occurrence. Its controls preserve the block ID and refuse a
stale document or editing visit. The clipboard carries inert reference fields.

In `DocumentBody`, the optional `renderVideo` receives the occurrence only after disclosure.
Bind the current reader and work before opening playback. With no host the caption and time
remain readable after disclosure. Rotate `visitKey` when the reader changes.

## Host edits in Blocks

An extension host can use `selectedProse()` to offer plain text conversion. It returns an empty
string at a valid root caret and `null` for selections that would lose inline formatting, embedded
content or nested structure. Capture `prepareInsertion()` before opening the host dialog. It checks
that the original selection, document and editing visit still own the insertion when applied.

For a reviewed change spanning several blocks, capture `prepareRevision()` and use the returned
body as the working baseline. Its apply command validates the new snapshot and declines if the
document or editing visit changed. It keeps untouched node views editable. A root extension can
also call `duplicate(payload, fallback)` with fresh domain identities to insert a copy directly below
the original and recover its new block ID. Each successful change is one ordinary undo step.

## Insert several Markdown blocks

In a Writing or Knowledge editor with the Blocks profile, place the caret in an empty paragraph at
the top level. Choose **More tools → Insert Markdown**, or open **Commands** with Ctrl/Cmd+Shift+K
and search for Markdown. Paste the source and choose **Preview blocks**. **Edit source** returns to the
same text. **Insert Markdown** places the reviewed blocks immediately before the empty paragraph and
returns the caret there. One Undo removes the insertion. Escape cancels without changing the draft.

Try **Insert Markdown into a report** in `Editor/Writing/Block Markdown`. Use the blank line between
the survey notes and tomorrow's plan. Check both task states and the code in the preview.

````md
## Return crossing

- [x] Record the tide
- [ ] Check the **western** buoy

```js
const route = 'west';
```
````

Use one line per paragraph or item, with blank lines between paragraphs. The supported forms include
hash headings, plain paragraphs, flat bullet lists and checklists, and complete code fences. Text can
include bold, italic and inline code. The existing [task parser](../document/README.md)
decides which bullet markers become editable checkboxes. Literal notation must survive conversion.
Links, images, nested lists, partial fences and source that loses a line are refused. For a
literal example, put the source inside a complete code fence. Ordinary paste keeps its existing behavior.

Review accepts up to 256 lines and 16,384 Unicode code points at a time. The whole result still has
to fit the host's document limits. The [insertion command](src/components/editor-markdown-insertion.ts)
uses the exact snapshot shown in the preview, with fresh block IDs. It rechecks the live document and
selection before dispatch. A changed destination or a refused insertion leaves the source selected to
copy while the dialog remains mounted. Closing or leaving the editor discards the source. Saving and
publishing remain with the host. [Why a separate review step](../../docs/research/product-visits/pasteblocks.md)

## Edit one block as Markdown

Writing and Knowledge expose **More tools** → **Edit block Markdown** for a single selected top-level paragraph,
heading, or code block. The editor exposes an initial projection only when parsing it reconstructs the exact
native node. Paragraphs and headings use one CommonMark line with plain text, bold, italic, or inline code
when the combination round-trips. Code blocks use a complete backtick or tilde fence, an optional language
tag of up to 64 ASCII letters, digits, underscores, dots, pluses, hashes, or hyphens, and retain all LF line
breaks and whitespace in their bodies. Source text and the validated result are subject to the existing
snapshot byte budget; unrepresentable input is refused, not trimmed into an editable conversion.

The applied source must remain that same block kind. It may change heading level or code language, not block
ID, language/direction metadata, text alignment or other blocks. Invalid or stale Apply retains the source
draft for correction; Cancel discards it without editing. A successful Apply uses the existing native
transaction, history and snapshot callbacks, never the host Save or Publish. A retired visit cannot apply.

The dialog opens in CommonMark whenever that preserves the block. If only the extended syntax preserves it,
the dialog explains why and selects **Enable ^superscript^ and ~subscript~ before editing** for this visit.
Clearing the checkbox in that case hides the source and disables **Apply** until you select it again.

In a paragraph or heading, one unescaped caret or tilde on either side of nonempty text creates the corresponding
native mark. The enclosed text can contain bold or italic and must start and end with a non-space character.
Script spans cannot enclose another eligible script delimiter or inline code. Escape literal delimiters as `\^` and `\~`.
Repeated delimiters and unmatched delimiters remain text. Switching the option on reprojects literal script
spelling from the original block. A changed source draft keeps its chosen mode until it is restored or the dialog
closes. CommonMark import and editing with the option off treat script spelling as text.

Recognized LaTeX, wiki link and literal script-tag notation keeps its spelling or is refused if CommonMark
would alter it. Inline code and complete code fences preserve ambiguous markup verbatim. Rich links, notes, ruby,
styling, media and opaque components fall outside the editable projection.

## Development

Run `bun run storybook` to use the existing shared UI Storybook on port 6007. Follow the shared
[sidebar](../../apps/web/.storybook/README.md#sidebar-organization) and [source layout](../../apps/web/.storybook/README.md#source-layout) conventions.
The [Editor overview](https://storybook.rezics.dev/ui/?path=/story/editor-overview--catalogue) links concrete
writing, reading and preferences examples. Open `Editor/Writing/Rich Text Editor` for the component.
In `Editor/Writing/Presets`, try Writing, Knowledge, Compact or Read-only. Narrow Notes puts the notes
in a small column with **Find and replace** and **Bold** pinned. Use Tab to move between pinned
commands and Escape to return to the note. **More tools** opens the other utilities in a narrow pane.
New Reply starts empty. Custom bold shortcut binds Bold to Ctrl/Cmd+Shift+9 and
disables the Italic shortcut. Save draft and Ctrl/Cmd+S keep a snapshot for this visit only.

In [Block Markdown](https://storybook.rezics.dev/ui/?path=/story/editor-writing-block-markdown--field-notes),
place the caret in the sample paragraph and choose **More tools** → **Edit block Markdown**.
Add `# ` at the start and choose **Apply**. The draft stays available for correction. Cancel and reopen
to see the original, or remove the heading marker, change the emphasis and apply again. Undo restores
the paragraph. Try removing the closing code fence or selecting the quotation to see the other limits.
Open the last paragraph to edit `H~2~O` and `cm^3^` with the checkbox already selected.

Scripted editor interactions and the selected-block round trip stay in the browser regression suite
with their original story IDs and `!dev` tags. They do not run when browsing the manual examples.
The Web Storybook's `Content/Studio/Studio Entry` and `Content/Knowledge/Workspace` show the surrounding author workflow.
Build with `bun run --cwd packages/editor storybook:build`. Publish a source-only development snapshot with
`bun run --cwd packages/editor storybook:deploy -- --local --source-only`. Both call the existing Web scripts;
the combined Web and `/ui/` output already includes Editor. Extra arguments are forwarded.
Run `bun run typecheck` for types and `bun run test <file>` for a focused package test. The package check runs
[reader and editor interactions](tests/editor-stories.test.ts) in one browser suite. Each selected story file
must produce passing results. The stories own their assertions. Use `bun run test:stories <story-file>` for
a single story file through the same UI Storybook configuration and routed private-network runner.
`bun run test:stories:slow-frames` uses the shared delayed-frame setup. UI's own suite selects only UI stories.

Preference enum and scope controls use native pickers for their short fixed catalogues, retaining the operating
system's touch/keyboard affordances and browser accessibility. The longer command catalogue supplies search.

## Integration

Adopt the complete controls and interaction composition of
[Reactjs Tiptap Editor 1.0.48](https://github.com/hunghg255/reactjs-tiptap-editor/tree/496b84967ef58b85465edb1c4eae517de11fba73)
at revision `496b84967ef58b85465edb1c4eae517de11fba73` as the source for the shared editing experience.
Tiptap primitives and a locally assembled generic toolbar alone do not meet this requirement. Adapt the upstream
formatting, block/slash, link/media and table controls around the existing Tiptap instance, `RichTextEditor` public
contract and `@rezics/document` schema. Preserve the current pinned engine; upstream node definitions, a second
StarterKit, a second editor/history instance, demo persistence and external services are not part of this adoption.

Keep copied or substantially adapted source together with its upstream path, exact revision, local adaptation notes
and the upstream MIT copyright and permission notice. Reuse the complete applicable controls rather than only
their visual styling. Bind their action registry to the existing schema-aware commands and media/mention ports;
preserve stable block IDs, language/direction, ruby, footnotes, mentions, opaque extension payloads and table content.
Do not convert the document through HTML, Markdown or another block model to accommodate a control. Table controls
use maintained ProseMirror table mechanics against the existing table roles. Scope upstream global editable, locale
and slash state to the editing visit; a second editor or read-only preview cannot change another editor's state.

The source comparison considered these pinned alternatives:

| Product                                                         | Revision and license                                        | Decision                                                                                                                                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reactjs Tiptap Editor                                           | `496b84967ef58b85465edb1c4eae517de11fba73`, MIT             | Adopt its complete Tiptap 3 control composition with the adapters above.                                                                                                              |
| [Tiptap UI](https://github.com/ueberdosis/tiptap-ui-components) | `799929bea4804c73767562b69f8acc2acdb8ac86`, MIT             | Public Simple template lacks the full table/slash experience; its accessible toolbar is an available adaptation source with its own notice. Paid templates are outside this adoption. |
| [Novel](https://github.com/steven-tey/novel)                    | `fa95098e66476c466faebb8211baa5869c101a9c`, Apache-2.0      | Inspected composition uses Tiptap 2 and lacks a complete table experience.                                                                                                            |
| [BlockNote](https://github.com/TypeCellOS/BlockNote)            | `58a40d2f55553110266de6bd644026b863ae5445`, MPL-2.0 core/UI | Complete block product, but its blockGroup/blockContainer schema would require a separate document-model migration; XL has separate GPL/commercial terms.                             |

The editor package owns command/schema adaptation, instance isolation, selection and composition continuity, translated
accessible names/pressed states, keyboard toolbar entry/travel and touch/RTL integration. These are explicit gaps
in the adopted source, not assumed library guarantees. Ordinary command menus still use the public `Menu`
contract; text-range formatting uses the editor selection layer. Domain hosts retain account/session replacement,
permission and disclosure, private-draft departure, uncertain commands, revisions, save/publication review and
authorized media access. These business rules justify custom integration; generic editor controls do not.

The first bounded source adaptation is in `src/components/editor-upstream/reactjs-tiptap-editor`: its action
control now serves the existing formatting/history toolbars, and its complete table action groups use the current
document schema through `editor-table-commands.ts`. Table selection/paste, row/column operations, merge/split,
headers, resizing and cell navigation share the existing editor/history instance. The upstream table bubble's
groups use an in-flow toolbar and the public responsive `Menu`; interface labels remain separate from document
language. The adjacent provenance identifies the copied/adapted source and retained MIT notice.

The adopted slash groups also supply the searchable block picker in the public responsive Menu, including a
return to Paragraph. Table insertion from either entry point opens the upstream 10×10 size grid, with keyboard
travel, explicit row/column inputs and a header-row choice. Its selection belongs to the current editing visit;
confirmation inserts in one transaction and cancellation keeps any typed slash. The original discoverable,
labeled formatting toolbar, docked touch controls and wrapping caller save/submit slot remain intact.

The adopted link view/edit blocks operate on an exact saved link extent, with URL validation, open/edit/unlink
actions and restoration of the original caret. The upload dialog keeps the chosen file and alt text through
responsive presentation changes, then enters the existing authorized attachment lifecycle. Link text, link
attributes, opaque media IDs and caller upload/save/publication behavior stay with their existing owners.
Changed or retired targets cannot dispatch an old control, and deferred focus respects newly focused controls.

Source is not usable-journey acceptance. Web owns subsequent rich-document round trips, table and
media operations, keyboard/touch/IME/RTL/screen-reader use, native undo, two-editor isolation and caller save/publish
continuity. Root owns publication and sampled review. Those checks are separately scheduled after the code-only window.

Use `screen` for portaled menus and sheets. Wait for editor focus before sending the next key.
The return helper in `editor-menu-helpers.ts` respects focus chosen after dismissal. A controlled echo
keeps the ProseMirror selection and link draft. The address field owns initial focus once per opening.
One link bubble serves selections and carets across toolbar modes.

The touch bar derives its one Tab entry from currently rendered and enabled controls. If its remembered command disappears, Tab enters at the first available control without moving focus during recovery.

Editing continuity keeps one active document, caret, undo history and upload lifecycle. Preview and history open on
demand within that visit. Save and publication remain explicit actions; an uncertain command retains its independent
frozen intent while newer edits stay in the working document.

Decision: native `beforeinput` history uses a visit-bound editor prop over the existing ProseMirror history;
the installed plugin's eager handler is disabled, and only an actually applied step consumes the event.
Native Edit-menu/mobile undo (`historyUndo`) and redo (`historyRedo`), keyboard undo (Ctrl/Cmd+Z) and redo
(Ctrl/Cmd+Shift+Z or Ctrl+Y) share the toolbar's native ProseMirror history.
The DOM boundary admits only a cancelable, uncanceled history input targeting the focused current editable canvas,
outside event or editor composition. Unavailable steps bubble; retired callbacks cannot affect a later equal document.
History commands report application only when dispatch changes editor state; an absent or filtered transaction bubbles.
Caller key handling runs first; only a handled shortcut is consumed, while composition, read-only mode and retired
visits cannot dispatch history commands. History commands keep editor focus. Hiding the mounted editor for preview
or version history retains its history; controlled echoes and editability toggles retain it too. An external document
replacement clears both history stacks in the existing editor, and a replaced editor starts with its own history.
For one reviewed change, `replaceBlockRef` checks the exact published snapshot, current editable visit,
mounted block identity, type and content before dispatch. It validates the resulting document, isolates
one undo step and synchronously publishes the snapshot to the caller. The [Notes recovery visit](../../apps/web/src/knowledge/history-recovery.md#recover-one-paragraph)
keeps its own revision and reference checks.
Keyboard, native input and visit acceptance extend the existing touch-bar `UndoRedo` story; the focused
inline-lifetime regression runs it alongside `InlineLifetimeJourney`, keeping the existing story inventory.
Its authored `InputEvent`s illustrate one-step history, empty stacks, cancellation, composition, replacement and
retirement; they do not establish native Edit-menu or mobile behavior. Verifier acceptance still owes both named
history/lifetime regressions and ordinary Studio/Knowledge native history, keyboard parity and private replacement;
original launch acceptance remains owed. Input dispatch is O(1) plus the existing bounded history transaction, with
no reads, polling, storage, listener fanout or per-consumer state.

This shared history capability is inherited by Studio Book/Column ([workspace](../../apps/web/src/studio/workspace.tsx)),
[native drafts](../../apps/web/src/studio/native-draft-composer.tsx),
[Threads new/reply/revision](../../apps/web/src/threads/composer.tsx),
[Knowledge private pages](../../apps/web/src/knowledge/private-page.tsx), catalogue
[authored fields](../../apps/web/src/features/catalogue/authored-field-view.tsx),
[Manga fields](../../apps/web/src/features/catalogue/manga-profile-field.tsx) and
[Recipe editing](../../apps/web/src/features/catalogue/recipe-editor-view.tsx). Import inventory finds no exception
requiring a page-local history binding. Equal bytes from a different owner/session/source still require the host's
existing editor key/remount; equality cannot identify a new private draft.

The Emoji button and Commands entry use the [shared Unicode picker](../ui/docs/controls.md#symbol-pickers).
The host supplies the interface locale independently of authored language. One choice inserts ordinary
text at the captured caret or replaces a text-only selection in one textblock; it admits no markup,
node, media or additional persistence. The selection and editing visit must still match on commit.
The insertion is one distinct native undo event. An object selection, a cross-block selection, IME,
or a read-only/retired visit cannot dispatch it. Library components and local locale data load only
after opening, and closing the picker returns focus through the shared responsive dialog.

The shared schema's [DOM round-trip contract](../document/README.md#interoperability) is inherited automatically by
every `RichTextEditor` host: Studio workspace (Book and Column), native draft composer, thread/reply composer,
Knowledge private editor, authored catalogue field, Manga field and Recipe editor. Caller workflow migrations remain
with their owners: [Studio](../../apps/web/src/studio/README.md) owns its canvas and navigation, with the
[shared editing visit](../../apps/web/src/studio/workspace-language.md) owning save/preview/publication continuity;
[Knowledge](../../docs/capabilities/knowledge/README.md#writer-and-reader-experience) owns its pending workspace migration.
The other hosts inherit the schema repair within their existing workflows. Native writer and publication authority
remain in those owner contracts and the [catalogue editing contract](../../docs/capabilities/catalogue/catalogue-editing.md).

`RichTextEditor` also supplies optional `onSnapshotPending()` and `onSnapshotError(rawNodes)` callbacks. Pending is synchronous with a document update, before the existing debounced validated `onChange`. An update whose document is the one last published is an echo and reports no pending, so it keeps Send enabled. Error supplies only the live unnormalized editor node tree, for explicit local recovery; it is never a valid snapshot or a submission signal. The caller must retire its callback work with its existing visit. This adds no storage or second publication path.

`RichTextEditor` accepts an optional `lookupMention(handle, signal)` source. After a 200 ms typing pause
the editor requests one exact match. Stale lookups are aborted. A null result or failure permits an explicit
retry while the same query and visit remain current. Choosing a match inserts an inline `mention` containing
only its `accountId`. Without a source, `@` stays plain text. `DocumentBody` accepts a `mentions` map of
account ids to current handles and a `locale` (English by default). It renders localized agent links or a
plain `@` for unresolved accounts. Handles render as text.

`DocumentBody` derives visit identity from sorted-key structural JSON, so renderer-supported snapshots remain readable,
equivalent property-key orderings keep disclosure, and changed document content resets it before paint. A changed
`visitKey` also retires disclosure, including equal document bytes from a new source or revision. Reader option,
locale, class name and callback updates keep the current visit's disclosure. The
[footnote integration contract](../document/FOOTNOTES.md) defines the public controls, labels and caller obligations.

Decision: custom block mappings retain only authored common fields on their rendered output: `id` as `data-block-id`, plus `lang` and `dir`. A code or table callback that returns its supplied `defaultContent` keeps the existing semantic markup; a replacement output receives a block wrapper carrying those fields.

`Prose` is the surface for documents, in the reading page (`DocumentBody`) and in the editor. Body text is interface text. Only a Work title, marked with the `work-title` class, takes the serif face. A line holds about 65 characters (36 em for Chinese, Japanese and Korean, where a character is an em wide), and CJK text gets more leading. The styles live in `src/prose.css`. Mixed-script reading stories set `lang` on the existing wrapper around `DocumentBody` so that measure and leading inherit from the document language rather than the Storybook interface locale. Mixed-script editor review stories set document language with the editor `lang` prop and keep Storybook locale on the shell; chrome labels stay the caller-supplied defaults. 390 and 1280 remain viewport review inputs, not a narrowed inner canvas.

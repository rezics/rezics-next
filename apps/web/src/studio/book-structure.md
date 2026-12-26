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
paragraph and choose **Reader choice** beside Atlas, or type `/choice`. A choice between two sentences
splits the paragraph. An existing selection, list, quote or table cannot be replaced with a choice.

Write each option in the chapter language. Open the next step under the option to choose what follows.

- **Keep reading** continues in this chapter until the next choice. When all options continue, the author
  can allow several selections and set a minimum and maximum.
- **Go to a chapter** jumps to that placement. **Visit a chapter and return** also remembers where to
  resume. At the end of a visit the reader can return to the remaining text.
- **Return or finish** resumes the previous visit immediately, or finishes if there is none.
  **End the story** finishes immediately, including during a visit.

Find a chapter by title or number in the loaded outline. Use **Load more chapters** for later entries.
The number and part path distinguish two placements of the same source. A destination stores the occurrence
in the draft outline. Opening the picker reads outline metadata only. An unloaded destination keeps its
identity when editing the wording.

Open **Reply and rules** to write a response, hide or disable an option until its conditions hold, or change
named integer counters. Counters begin at zero. Every condition in a group must hold. Changes run in the
order of the chosen options in the text, then in the order the author added them to each option.
To reveal a place or event after a decision, copy the option's read-only **Narrata choice key** here
and paste it into the matching field in [Atlas Studio](../atlas/studio.md). Renaming or translating
the option keeps that key.

Use **Edit choice** in the text to revise, move or remove a choice. **Place after** offers the chapter start
and the other top-level blocks. Applying a change adds one step to the editor history. Save the chapter
draft, review the saved version in the outline, then prepare the Book release. A draft preview shows the
option wording. The interactive reading session belongs to the Gamebook release.

Each native Blocks [choice](../../../../packages/narrata/src/choice.ts) contains its full set of options.
To create another body language, copy the source passage into the translated draft with rich text paste.
Translate the labels, replies and explanations for disabled options. Keep choice and option identities,
order, selection limits, destinations, conditions and effects aligned across languages. Ordinary block IDs
and the amount of prose between choices can differ. Insert a fresh choice for a new decision in the same
chapter, since pasting an existing one there would duplicate its identity.

## Check the outline

Compare [the full outline](../../tests/studio-hosted-outline.test.ts),
[one page](../../tests/studio-hosted-outline-window.test.ts) and
[manuscript ownership](../../tests/studio-hosted-manuscript.test.tsx). Exercise nested
moves, duplicate source occurrences, depth refusal and edited languages. Open a released
chapter before and after a private move and compare the public identity and bytes.

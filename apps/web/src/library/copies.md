# Manage exact copies

[Library](README.md)

Use the [copy contract](../../../../docs/capabilities/library/copies.md) for identity and privacy.
A Subject can have several copies. Editing one inventory row must preserve the
other rows, their loan state and any independent personal record.

## Copy reading context

Each FULL copy row carries its own bounded native context from the same page request. The native Library
owns copy revisions, profile meaning, private source/location/acquisition-date/note fields and allowed
actions. Web renders `available`, `unsupported`, `scope`, `withheld`, `missing` and `unavailable` as
distinct states. It shows selected property-keyed facts for `unsupported`, but only `available` supplies
Work links. Qualified `schema:datePublished` values retain their recorded calendar precision;
`schema:author` remains an author fact, `acquiredOn` remains private acquisition metadata, and a profile
release digest is never an edition fact. Context does not change copy readability or authority, and the page
does not hydrate Subjects per row. Work destinations return to the same localized inventory address using
only its subject filter and opaque cursor.

## Comparing copies

The edition title links to the Subject. Compare values across the selected holdings in page order. Skip an
optional field when all selected copies lack it. When only some lack a value, keep the field for each holding
and mark missing values explicitly. A recorded unknown, a clear and an unavailable condition stay distinct.
The comparison keeps exact identifiers and revision numbers in a disclosure.

Inventory rows can lack grades. Choosing **Edit this copy** requests the one private detail.
Retain its saved labels and grades for the same row, revision, kind and status on this visit.
Show an unchecked peer separately from a confirmed empty field. A newer revision retires
the old selection. A refused read drops its detail and resets the comparison. Opening
the comparison itself fetches nothing. Cancel returns to the card if it still exists.

Use localized names for the fixed grades after the point read resolves the original values.
Only changed, admitted observations enter an edit. Clearing one leaves the other field
and its original acceptance intact. Changing the edition or kind of a new copy drops
the old grade draft before dispatch.

**Leave unchanged** restores the original grade in the form. During conflict review,
show both incoming grades. If edits are no longer available and the user has a local
change, leave the draft open until they restore the grade or can inspect it again.

## Copy editor

A scoped inventory carries the selected subject and matching cover into creation. Only the unscoped
form asks the owner to choose a work. Dialog and sheet cancellation use the shared header control.
Inline forms retain their own Cancel button.

The production inventory editor uses the public `ResponsiveDialog` for both the phone drawer and desktop dialog.
Its one form stays mounted across the existing 768px presentation boundary. The shared component restores the
same connected control and its text selection where the installed control supports selection; composition remains
on that control rather than being recreated from draft state. Copy code owns the draft, departure decision and
immutable native command. Inline creation stays a normal page form with the same departure protection.

Identify each holding by edition, location, note, platform and loan state. Compare the displayed facts on this
page and show a short reference only for otherwise indistinguishable copies or loans. An exact copy, editor,
loan details and receipt keep exact references in the identifier disclosure. Preserve the full holding ID
on printed or downloaded labels and accept those labels in exact lookup. Keep the saved location and note
visible when editing. The location field and any existing
platform are available immediately. More holds source, acquisition answer, dates, note, condition and the picker for an unassigned
platform. Invalid submission opens the required fields and focuses the first invalid control. Disclosure and
presentation changes retain mounted fields and exact entered values. An unavailable point read keeps the saved
identity and retry path, with editing withheld until the holding is admitted.

Location and source keep the existing 200 Unicode-character limit; notes keep the existing 1,000-character limit.
The editor shows a character count and adjacent correction text without truncating input. A correction summary
links to each invalid control. Calendar controls retain their existing blank and day meanings. Available kind
and status choices retain released order, localized labels and fallback language. Unavailable edition, profile
and detail reads use the existing retry or return path.

The final action row stays reachable in the form's scroll surface, including the keyboard-sized viewport and bottom
safe area. Pending and uncertain commands announce their state. An explicit retry sends the captured command with
its original credential, key, kind, revision and fields; later visible edits never rewrite that command. Conflicts
adopt newly read values for untouched draft fields after explicit review, keep local edits including a cleared
amount or field, and take the incoming revision without a discard prompt. Deletion confirms the saved holding,
including the title and original location even if the draft has changed. Cancel receives focus first and
returns to Delete. A confirmed deletion offers Undo only with native deletion evidence. A known open loan
blocks deletion and a new disposal date. Pending or uncertain loan commands also lock the editor's departure.
The native writer remains responsible for concurrent changes and active-loan refusal.

Shell close, Escape, backdrop, drawer dismissal and browser navigation use
[CopyDraftNavigation](copy-draft-navigation.tsx). Only unsaved edits offer a draft discard.
Pending or uncertain individual commands keep the editor open. The [move review](../../../../docs/capabilities/library/copies.md#leaving-a-copy-review)
has a separate choice about losing retry details after a request settles.
A blocked exit during a request cannot become permission to leave later.
Stay comes first and returns to the connected opener or the review’s recheck control.

A completed shell close can return focus only to the current connected inventory launcher.
Replacement native reads and retired private lifetimes remove the old form. Stable presentation
grants no read or dispatch authority. Shell completion from an older editor cannot close a newer editor.

Use the shared `@rezics/ui/responsive-dialog` for presentation.
Copy owns admission, draft preservation and the effect of a dismissal.

**How I got this copy (private)** defaults to **Not recorded**. The enhanced editor omits an
unchanged answer. A deliberate clear writes null. In the [editor journey](../stories/library/copies/copy-editor-journey.stories.tsx),
clear a purchase and review the concurrent answer. Adopting the current revision keeps the local
clear in the draft until Save. See the [Copy contract](../../../../docs/capabilities/library/copies.md#how-you-got-a-copy).

## Reopen an exact Copy

Owners can enter a Copy ID in Copies, paste a single downloaded label or open a holding from a Loans row.
Pasting extracts the exact ID locally from a supported label and leaves navigation to explicit submission.
The optional title never selects a holding.
`/library/copies/$id` is a private localized destination. It requests the exact Copy through the existing
`copy.get` FULL point read after current viewer admission. Opening and retrying the address require no inventory
window or edition lookup. Missing and concealed point reads share the native permission outcome, and Loans
keeps its explicit deleted and missing copy states.

The point result must match the requested Copy ID, locale and viewer. An address, credential or read-admission
replacement retires the displayed details and pending controls. The existing editor uses the point revision and
current native command guards for editing, conflict review, deletion and Undo. Loans links carry the current
filter, direction, due-through day and opaque cursor. Returning rereads that window through Loans under current
authority, including its existing cursor recovery.

[Mounted Copy route](../../tests/library-copy-exact.test.tsx) and [Loans links](../../tests/loan-controls.test.tsx)
cover the exact handoff, update and return, failure recovery, and viewer retirement.

## Review a changed copy

An incoming Copy is the current baseline. Keep local changes in the dirty draft
for review and save against the received revision. Verify an active-loan refusal,
an uncertain write and return to an exact inventory position through the
[copy window](copies-windows.md) and [loan controls](loans-reading.md).

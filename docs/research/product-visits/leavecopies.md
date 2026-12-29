# Can I safely leave after a move loses its reply?

[Current contract](../../capabilities/library/copies.md#leaving-a-copy-review)

A box of books has reached the South bookcase. The blue cloth binding saved.
The pencil sketch and foldout map both reported an interruption. The reader
needs to know which records will survive closing the review, and where to go
to find out what happened.

## Where the old question went wrong

In **Interrupted Move** on Web, the six selected IDs produced one confirmed
save, two unknown results, one rejection, one changed revision and one withheld
copy. **Return to shelf** asked about discarding unsaved Copy changes.
The keyboard started on **Stay**, but the phone showed the solid **Discard**
button first. The description mentioned losing retry information. The most
prominent words suggested a conventional unsaved draft.

Rechecking found the pencil sketch already at South. Only the foldout map
needed its original request again. Leaving could lose the means to retry that
request, even after an unrelated copy had saved. It could never undo a move.

## What to preserve

[GNOME's dialog guidelines](https://developer.gnome.org/hig/patterns/feedback/dialogs.html)
put cancellation before affirmation and avoid binding a destructive action to
Return by default. [Carbon's modal guidance](https://carbondesignsystem.com/components/modal/usage/)
asks the title and action to explain the same consequence. The
[WAI-ARIA dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
allows a logical next step for return focus and recommends considering the
least destructive initial target for hard-to-reverse decisions.

The local [Footprint import](../../../apps/web/src/footprint/run-departure.tsx)
keeps the safe action first, identifies the work at risk and remembers the
opener. [Base UI's popup at v1.10.0](https://github.com/mui/base-ui/blob/v1.10.0/packages/react/src/dialog/popup/DialogPopup.tsx#L92-L141)
(MIT) passes initial and return focus separately to its focus manager. This
lets the [Copy guard](../../../apps/web/src/library/copy-draft-navigation.tsx)
return a move review to its read-only recheck. For ordinary drafting the opener
is a better destination. A reader who interrupted typing with Escape can
continue at that field.

## Different consequences

An unsaved location draft really can be discarded. An editor that has already
saved a loan separately explains that scope. An outstanding individual command
allows only staying until its outcome can be confirmed. A submitted move group
can instead contain completed, refused and uncertain records together. Leaving
that review intentionally clears local retry details without submitting any
more work. A departure attempted during processing cannot authorize a later
discard as the result arrives.

## Follow the two interrupted copies

On the Web inventory we marked six bindings at North as seen, paused, selected
those copies and confirmed the eligible moves to South. After the interrupted
response we chose **Return to shelf**. The first action in both reading and
keyboard order was **Stay**. Escape and Stay returned focus to **Recheck
remaining copies** with the same IDs, destination and results. The recheck found
one more success and made two requests eligible, including the original retry
for the foldout map. Explicit confirmation brought the destination to five
books, including its green jacket.

A second visit used the loss action after rechecking. South held three books,
the green jacket plus the two completed moves. No further move was needed to
find them. This deliberate exit matters when the reader has to stop despite
an unresolved result. Forcing a retry just to leave can itself change a shelf.

In the [individual editor](../../../apps/web/src/stories/library/copies/copy-editor-journey.stories.tsx),
the paperback’s location draft survived Stay. After Discard, reopening showed
the original hallway shelf. A delayed save then lost its acknowledgement.
Neither the pending nor the unconfirmed prompt offered discard. Returning to
the editor and retrying the original save recovered the archive location.

These visits used synthetic Web requests, keyboard at 1280 pixels and
emulated touch at 390 and 320 pixels. They cover the local controls and
rendered focus targets. They cannot establish how a browser phrases its own
tab-close warning or how a screen reader announces live changes.

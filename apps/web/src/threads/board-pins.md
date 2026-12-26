# Pin discussions in a publication place

Realm Home renders pins in the order supplied by the native discussion projection. The
[Realm publication controls](../community/realm-community/publication-controls.tsx) request advice for
the displayed threads and their exact opening revisions, including the pin generation when supplied.
The thread view requests advice for its own opening. Only current advice for the viewer, place and
selected sources can offer a change.

Confirmation belongs to the advised row, displayed title and action. A replacement row or changed title
closes it. All rows on a page share the same capacity decision. Confirming one change consumes that
advice immediately, closing other confirmations before another change can use it.

The [native write](../../../../services/kernel/src/content/boards-contract.md#publication-pins) sends the desired
pinned state for one place, kind and thread with an idempotency key. An unpin acknowledgement must
explicitly report `pinned: false` and a null position. An uncertain outcome keeps the action and title
beside Retry. Only the original command, sender and key can be retried during that visit.

After a conflict or denial, refresh the supplying Realm snapshot or the thread's advice before confirming
another change. Acknowledgement triggers that refresh automatically. Replacing the place, viewer,
credential or selected opening revisions retires command recovery and late results.

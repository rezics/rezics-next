# Realm setup caller lifetime

A Realm needs a name and an access preset. Its summary and encyclopedia catalogue are optional.
Show the signed-in account beside Create. It receives the initial owner role. Membership is a separate choice.
Focus the saved name on creation. It links to Realm home. The receipt explains the owner's separate membership
and links directly to [Members](members/README.md) and Settings. Only an open public Realm allows self-join.
A different manager can add the owner directly. Each destination checks its own current permissions.
Use the [access presets](../../docs/realm-management.md#choose-how-people-find-read-and-join-a-realm)
to choose reading, discovery and joining. Changing a preset does not populate the public introduction
from the internal summary.
The management workspace checks current setup
access before offering the editor. The editor reads the Realm and viewer actions, then uses the current head
and a request key for settings or address changes. An orphaned Realm is read-only even at a bookmarked editor
URL. Both forms stay hidden until a fresh read confirms writable governance and the relevant viewer actions.
Boards have their own editor.

Leaving the catalogue closed requires no Context lookup. Untouched settings omit `contextId` on both create and
update. Creation then returns a null choice. An update preserves the saved choice, even when it cannot currently
be read. Opening the catalogue can resolve a saved choice for display. Searching alone selects nothing. Compare the resolved draft and saved choice side by side
when space permits. Show each supplied name once, allow expansion of long labels and compare reference
abbreviations against all current options. Closing the picker keeps the draft identity inspectable before save.
Leave manual lookup folded for an already configured catalogue unless an unresolved edit needs it.

Choosing a result or editing a reference starts a separate Context draft. In the open field a complete
new UUID resolves after 200 ms of visible, online time. A prefilled reference by itself never selects
anything. Edits and a different search retire older checks. A directory request may follow up to three
empty windows, including an exact empty-string cursor. Only null means the native list ended. Saving requires a successful exact
lookup, including for Global or an explicit reselection. If a lookup fails, a reference is erased or a selection
is cleared, the organizer must resolve a choice or explicitly discard the Context edit. Closing the disclosure
keeps the draft. Discarding restores the current baseline and never removes a saved choice. Kernel checks the
supplied Context again on write. Setting up a catalogue grants no publication rights.

The setup route captures the original QueryClient session observation before its private read. The response
identifies the session subject established by that same request. The form requires the actual subject to match the
active visitor. Reading requires a current session. Commands also require its CSRF token. Loader envelopes carry
only serializable observation data. The session counters can detect replacements only in the cache they observe.

A session change, query error or removal, target or locale change, and final unmount retire the mounted caller.
Every command and read rechecks the caller before accepting a result. Commands retain their exact operands and
request key after an uncertain outcome. For an existing Realm the active form checks the same target once
after a conflict or an interrupted command. Creation without an ID never searches for a possible result.
A follow-up read cannot confirm a write. Refresh remains deliberate after a failed read or lost permission.
Before replacing the saved baseline, the editor compares each field with the previous head.
It adopts the new values for untouched fields and retains local edits for review. A settings PATCH carries only
changed metadata and an explicitly selected Context. Treat reading, discovery and joining as one
validated tuple for edits. Send all three choices together so a change in readership never selects
a different default. A change to the draft or observed head invalidates consent to a wider audience. This preserves a second manager’s visibility restriction
when the first organizer sets up a catalogue. Address edits remain independent.

Changed settings, address and Context inputs and unsettled commands participate in authoring departure. Leaving
retires the current caller and its local retry state. A command that the server accepted may finish after departure.

The Context picker limits each directory turn to four sequential reads including the first. A saved or
explicitly entered reference can request one exact readable Context. Restart drops only the directory cursor
while preserving the query and current draft.

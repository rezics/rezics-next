# Realm setup caller lifetime

A Realm needs a name and visibility. Its summary and encyclopedia catalogue are optional.
Show the signed-in account beside Create. It receives the initial owner role. Membership is a separate choice.
Focus the saved name on creation. It links to Realm home. The receipt explains the owner's separate membership
and links directly to [Members](members/README.md) and Settings. Public Realms allow self-join. In a protected
Realm, a different manager can add the owner. Each destination checks its own current permissions.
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

Choosing a result or editing a reference starts a separate Context draft. Saving requires a successful exact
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
request key after an uncertain outcome. A definite conflict requires refreshing the current Realm head before
editing again. Before replacing the saved baseline, the editor compares each field with the previous head.
It adopts the new values for untouched fields and retains local edits for review. A settings PATCH carries only
changed metadata and an explicitly selected Context. This preserves a second manager’s visibility restriction
when the first organizer sets up a catalogue. Address edits remain independent.

Changed settings, address and Context inputs and unsettled commands participate in authoring departure. Leaving
retires the current caller and its local retry state. A command that the server accepted may finish after departure.

The Context picker issues one bounded directory request per query, continuation, retry or restart. A saved or
explicitly entered reference can request one exact readable Context. Restart drops only the directory cursor
while preserving the query and current draft.

# Realm setup caller lifetime

The setup form creates a Realm with its title, summary, visibility and existing readable Context. The confirmed
receipt supplies the Realm home link. The settings link opens the same form for an existing Realm. It reads current
Realm metadata and viewer actions. A manager can then change the settings or optional named address using the
current Realm head and a request key. Boards continue through their own editor.

The setup route captures the original QueryClient session observation before its private read. The response
identifies the session subject established by that same request. The form requires the actual subject to match the
active visitor. Reading requires a current session. Commands also require its CSRF token. Loader envelopes carry
only serializable observation data. The session counters can detect replacements only in the cache they observe.

A session change, query error or removal, target or locale change, and final unmount retire the mounted caller.
Every command and read rechecks the caller before accepting a result. Commands retain their exact operands and
request key after an uncertain outcome. A definite conflict requires refreshing the current Realm head before
editing again. Accepted fields update their saved baseline while edits to other fields stay pending.

Changed settings, address and Context inputs and unsettled commands participate in authoring departure. Leaving
retires the current caller and its local retry state. A command that the server accepted may finish after departure.

The Context picker issues one bounded directory request per query, continuation, retry or restart. A saved or
explicitly entered reference can request one exact readable Context. The selected Context is revalidated by Kernel
when saving the Realm. Restart drops only the directory cursor while preserving the query and current draft.

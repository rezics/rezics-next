# Watch new discussions

Realm Home, Global and Realm discussion lists, and the managed classification directory use the
[same private watch](../../../../services/kernel/src/content/watches-contract.md#publication-watches-and-private-management).
The reader can keep one publication watch per place and publication kind. The optional in-app
notification preference and separate Thread watches for replies remain independent.

## Choose the scope

Opening **Discussion notifications** from a list starts a private read on demand. A guest can sign in
and return to the same list. A place watch includes all new discussions in that place, regardless of
the list query, question status, order or cursor.

In the managed Realm directory, [ClassificationWatchEntry](discussion-watch-entry.tsx) accepts one
direct assignment option and the observed policy revision. Its title names the selection. Do not infer a
watch from a URL, approval, hierarchy expansion, union, empty field or combined filter. A new discussion
must be published directly with that option and still qualify when delivery is checked. Moving an older
discussion here sends no alert. Moving it out ends its pending eligibility, even if it moves back later.

The control shows the current field and option when the reader can still see them. A different target
offers an explicit **Switch** alongside **Stop watching**. Switching begins with future publications.
If the selected option becomes unavailable, keep the stop action and omit the old label. Settings links
an available watch to its exact Realm selection. An unavailable row still supports private removal.

## Preserve a decision

The browser binds `GET /v1/publication-places/{placeId}/watch?kind=discussion` to the place, selection,
policy revision, visit and signed-in session. Missing or unavailable reader state hides watch commands
while leaving the list readable. Closing and reopening the popover within the same visit preserves
the observed watch revision and any pending change.

Each PUT carries that revision, requested state, current credentials and a fixed idempotency key.
Starting a scoped watch includes `choice: {choiceId, policyRevision}`. An active scope change also
requires `replace: true`. A lost response can retry those exact operands or inspect current state.
An acknowledged change triggers a fresh read. A conflict requires a new observation. A changed place,
scope or reader retires late responses and actions.

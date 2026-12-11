# Watch a publication place

Realm Home reads the current discussion watch through
`GET /v1/publication-places/{placeId}/watch?kind=discussion`. The browser binds that read to the current Realm and
signed-in session. A missing or unavailable reader hides watch commands while leaving the discussion feed readable.

Each `PUT /v1/publication-places/{placeId}/watch` request uses the observed revision, requested watch state, current
credentials and a fixed idempotency key. A lost response can retry the original command or inspect current state.
A revision conflict requires inspection before a new command. An acknowledged change triggers a fresh read.

Realm or reader replacement retires late responses and actions. The Settings watch inventory and self-removal use
the current account endpoints and the `publication` watch kind. Replies retain their own Thread watch.

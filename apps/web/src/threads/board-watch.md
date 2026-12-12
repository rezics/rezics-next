# Watch a publication place

Realm Home and the Global and Realm discussion lists share the same private watch control through
`GET /v1/publication-places/{placeId}/watch?kind=discussion`. The browser binds that read to the current place and
signed-in session. A missing or unavailable reader hides watch commands while leaving the discussion feed readable.

In a ready discussion list, opening Discussion notifications starts the first signed-in watch read. A guest
can sign in and return to the same filtered page. The watch covers new discussions throughout the selected
place regardless of the list query, question status, sort or cursor. Closing and reopening the popover
within the same visit preserves the observed revision and any pending or uncertain change. Dismissal
neither changes the watch nor refreshes the list.

Each `PUT /v1/publication-places/{placeId}/watch` request uses the observed revision, requested watch state, current
credentials and a fixed idempotency key. A lost response can retry the original command or inspect current state.
A revision conflict requires inspection before a new command. An acknowledged change triggers a fresh read.

Place, list visit or reader replacement retires late responses and actions. The Settings watch inventory and self-removal use
the current account endpoints and the `publication` watch kind. Replies retain their own Thread watch.

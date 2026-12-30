# Messaging delivery

A granted account opens `GET /v1/messaging/changes` without a cursor, then loads the native conversation list
and active history. The response gives the head as an opaque account-bound cursor. Send that cursor as `after`
on the next call. Apply every locator and its refresh before advancing the device's stored cursor. An aborted
request leaves that cursor available for retry. Devices carry independent cursors and share the account's native
read marker.

A page contains at most 32 ordered changes. `message` carries the conversation and committed message IDs,
`read` refreshes the account's current unread state for a conversation, and `conversations` refreshes the inbox
and the open conversation's authority. Refresh bodies, membership, and unread counts through the ordinary
Messaging routes. On reconnect, use the last loaded message ID as the conversation's `after` anchor and continue
through its forward pages. The change feed can replay the newest 512 positions. When it returns `reset: true` or a
cursor becomes invalid after key retirement, renew the feed cursor and reload the inbox and history through the
native endpoints. A request with `hasMore: true` can resume immediately.

On the Website, a healthy [Presence stream](../presence/README.md) wakes a nonwaiting change read.
The client also checks the cursor after 15 quiet seconds to recover missed hints and worker commits.
A disconnected stream returns to the native wait below. Only an applied page advances the cursor.

`wait=true` registers before the first read so a local commit during that snapshot can wake an empty poll.
After a confirmed HTTP mutation commit, the web process wakes only the accounts whose feed rows were appended.
The append returns up to 32 recipients for an ordinary HTTP mutation. A worker batch can cover 64 conversations
with up to 32 current or departed members each, deduplicates recipients, and returns no IDs for local wakeups.
The process holds at most 64 wait slots and four per account, including the first read. At capacity the request
returns its first page. An empty poll waits up to 850 ms for a wake, then makes one fresh read. The timer covers
worker writes, other web processes and a lost commit response. The idle wait holds neither a database connection
nor a normal admission permit. Both reads use the request's existing deadline. The held request reauthenticates
the credential before its second read. The page and the current exact platform grant share one database snapshot.
Clients pace empty retries and back off after a failure. Stop the consumer and discard displayed private state
on an authentication or platform-grant refusal. Resolve revoked or replaced membership through the affected
conversation's current native response.

The native mutation appends one locator per affected recipient in the source transaction. Each recipient's
sorted head lock serializes positions through commit across conversations. Replay of an existing send and a
read marker that stays at the same position leave the feed unchanged. A history locator records its membership
ID. The read checks that ID against the current active membership and advances its scanned cursor past hidden
entries. A departing member receives only an inbox refresh. An open connection has no queued message bodies.
Each Account erasure page publishes one conversation refresh per affected remaining member or cancelled invitee
in the same transaction as redaction or membership cleanup. The terminal account receives no new refresh.
After removing the terminal account's memberships, erasure deletes its head, preference and bounded change rows.

Optional browser alerts start disabled. `PUT /v1/messaging/notificationPreference` updates the viewer's
`enabled` setting. A message locator advises a generic alert only for an opted-in recipient while an incoming
message remains unread. A Web consumer may show an alert on a fresh live update when the browser has permission.
Deduplicate by committed message ID and suppress alerts during buffered catch-up. Notification and cursor
acknowledgements leave the native read marker alone. Browser notifications do not carry the message body or
sender identity.

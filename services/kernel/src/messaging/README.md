# Messaging

A platform-granted account can request a private conversation, create a group, or accept an invitation. Recipients
use the platform account ID already exposed by the public profile. Every API operation requires a direct Global
Context `gate:messaging` grant, current Account authority and the credential's existing self-account scope.
The exact grant stays closed to anonymous users, public openings and generic gate holders.

## Direct requests and groups

A direct request atomically creates one conversation for the unordered pair and records a required first message.
Only the requesting account and the named recipient can see the pending request. The recipient can preview the
first message and accept or decline. Ordinary history and further sending require acceptance. A closed direct
conversation cannot send. An active remaining member may read their previously accepted history. For a closed
direct conversation, a non-null latest message identifies previously accepted history, including an anonymous marker.
Closing a request before acceptance withholds its stored preview and returns a null latest message. A closed pair retains its custody claim
until Account erasure so a delayed initial request cannot recreate a conversation after both accounts leave.

A group has one owner and at most 32 active or invited accounts. The owner invites and removes accounts and can
transfer ownership to an active member. An invitation discloses the group name and current owner. The invitee
can accept or decline. Group history starts after the high-water mark at acceptance. Removal or departure ends
all access immediately. A later invitation starts a new tenure. An owner who leaves transfers ownership to the
earliest eligible active member. If every remaining active member currently lacks platform access, the earliest
retains ownership for when access returns. The group closes when no active member remains. Leaving does not remove another
person's history.

## Durable message order and read state

Message IDs are stable UUIDs. The server assigns a private, strictly increasing position under the conversation
lock. The newest page and `before` return newest first. `after` returns oldest first for reconnect, and
`after=start` starts at the viewer's earliest permitted message. The cursor is the last returned message ID
when another page exists. A cursor from another conversation or a prior tenure is invalid. Erasure keeps
anonymous position markers, so an acknowledged cursor remains valid through redaction.

The client generates `clientMessageId` once per outgoing message and retains it and the current `membershipId`
until acknowledgement. A retry
with the same normalized text returns the same message. Different text at that key conflicts. Replay is permitted
only while the original message belongs to the current tenure. A stale retry cannot create a new message in a
later tenure. Message text is plain text, trimmed, with at most 4,000 UTF-16 code units.

The read marker belongs to the viewer, advances monotonically through a currently visible message and carries no
public peer receipt. Unread counts incoming message positions after this marker, including an erased position
until marked read. The inbox lists 20 active or invited memberships by activity and UUID. As new activity changes
the order, refresh the first page. A history page holds at most 50 messages. Conversation history and each page
use indexed position seeks. The read marker looks up at most one prior send from the viewer, which makes unread
arithmetic independent of conversation size. One append updates at most 32 inbox activity keys.

## HTTP

Paths below share the `/v1/messaging` prefix. The mounted declaration and generated client own exact schemas. Group creation binds its idempotency key to the
first successful request. Reuse it to recover the original group, and use a new key for a new group.

| Method and path | Result |
| --- | --- |
| GET /conversations | Inbox with optional `cursor` |
| GET /conversations/direct | Find the viewer’s direct conversation by `accountId` |
| POST /conversations/direct | Start or recover a direct request with `accountId`, `body`, `clientMessageId`. Returns `initialMessageId` when this request key stored the supplied text |
| POST /conversations/group | Create a group with `title`, optional `accountIds` and the structured `Idempotency-Key` header |
| GET /conversations/:conversationId | Detail and current permitted roster |
| GET /conversations/:conversationId/messages | History with optional `before` or `after` |
| POST /conversations/:conversationId/messages | Send `body` with `clientMessageId` and `membershipId` |
| PUT /conversations/:conversationId/read | Advance own marker with `messageId` |
| POST /conversations/:conversationId/accept | Accept own invitation with `membershipId` |
| POST /conversations/:conversationId/decline | Decline own invitation with `membershipId` |
| POST /conversations/:conversationId/leave | Leave own active membership with `membershipId` |
| POST /conversations/:conversationId/members | Invite `accountId` |
| DELETE /conversations/:conversationId/members/:accountId | Remove a member or withdraw an invitation |
| PUT /conversations/:conversationId/owner | Transfer ownership to `accountId` |

Missing conversations and nonmembers share `not_found`. Invalid or unauthorized history anchors use
`invalid_cursor`. Invalid transitions or replay collisions use `conflict`. A current member without the
required owner role receives `forbidden`. Platform and credential authorization use Access problems.

## Account erasure and delivery

Account terminalization ends the account's access immediately and redacts its message authorship and body at
read time. The tracked Account tombstone effect clears private message bodies, sender attribution and replay
keys in bounded pages, removes the account's memberships and read state, clears direct-pair custody, and
settles group ownership. Other participants' accepted history survives within their own authorization.
Groups with no active members cancel outstanding invitations. Retired rooms retain their messages under platform custody. Closing membership gives no authority to erase another participant's messages.
The native PostgreSQL channel `rezics_messaging_change` emits committed `{conversationId, messageId}` hints.
A null message ID signals a conversation change. Delivery rechecks current membership and visibility. History remains
the authoritative source for reconnect. [Delivery, recovery and alerts](delivery.md)

The read-only legacy behavior reference is the previous REZICS checkout at `95167ceab`, including
`docs/contracts/community-interactions.md`,
`services/main/src/services/api/messages/index.ts` and
`apps/web/features/messages/pages/conversation-page.tsx`. Its direct conversation and private read flow inform
this design. Messaging uses the current account terminal and erasure rules. [Account erasure](../../../../docs/capabilities/accounts/deletion.md)

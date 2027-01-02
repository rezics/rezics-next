# Presence

[Reader experience](../../../../docs/products/community/presence.md) · [Redis storage](redis.md) ·
[HTTP contract](../http/presence.ts) · [Web subscription](../../../../apps/web/src/presence/client.ts)

Presence owns temporary activity and the live connection. [Access](../access/preferences-contract.md)
owns the versioned disclosure choices. Content, Community and Messaging decide who may participate.
Only Redis holds activity. Neither the public page nor the Website query cache includes a roster.

## Call as the current account

Use a direct account credential. The authenticated actor supplies the account ID and epoch.
The Website bridge checks its session, viewer and CSRF token and forwards the request to a fixed
Kernel operation. All responses are private and uncached. The [schemas](../../../../packages/operations/src/presence.ts)
reject additional properties. Do not send the draft, selection, client clock or a claimed actor.

| Under `/v1/presence` | Contract |
| --- | --- |
| `GET /preferences` | Read the current version and choices with `account:read`. |
| `PUT /preferences` | Send that version and the complete value with `account:update`. On conflict read again. |
| `POST /heartbeat` | Send a random client UUID, increasing sequence and complete activities with `account:update`. Each kind can occur once. |
| `POST /leave` | Send the same client ID and a higher sequence. A lost leave expires on its own. |
| `POST /snapshot` | Request an ordered topic window with `account:read`. Null slots have no disclosure. |
| `POST /stream` | Use the snapshot request body with a Bearer credential and read SSE frames from the response body. Use signed snapshots for proof-bound callers. |

An SSE subscription starts with a full snapshot. On a topic change or disconnect, replace it.
The request body keeps private lookup IDs out of URLs. A data frame contains a JSON object with
`kind` equal to `snapshot` and `data.views` aligned to the topics, or a single `kind` of
`message`, `inbox`, `privacy` or `ready`. Hints carry no resource IDs or message bodies.

## Lifetime and disclosure

The browser reports a visible, recently used page every 30 seconds. It stops reporting after two
minutes without input or scrolling, and leaves when hidden. A reply, edit or private message
switches renewal to 5, 10 or 3 seconds respectively. Restoring or focusing a draft is silent.

| Activity | Maximum lease after last renewal | Additional decision |
| --- | --- | --- |
| Online and recent | 90 and 120 seconds | Current account visibility, bilateral hiding and reciprocal follows |
| Realm and Thread | 120 and 90 seconds | Current readable parent. Thread viewing also counts towards its Realm. |
| Reply | 15 seconds | Current compose permission. A nested reply can appear in both the summary and its parent. |
| Edit | 30 seconds | Current author and revision permission |
| Private typing | 8 seconds | Current Messaging grant and exact membership tenure |

A privacy save advances its own PostgreSQL version before revoking older Redis leases. Every
named read rechecks [current authority](authority.ts), including both hidden lists. Invisibility
also removes participation in counts. If immediate revocation fails, anonymous entries expire at
their original deadlines. Missing or stale data must never enable a write or change a read marker.

## Bounded delivery

One visible tab combines a discussion with at most 21 Post targets or one conversation, plus
one Realm and four account previews. One read covers at most 49 topics and 56 Redis scopes.
For names, check at most 64 candidate occurrences, show up to three eligible names and count
only eligible people in the sample. Anonymous counts use one sorted set member per account.

Each listener accepts up to 2,048 streams and eight per account. Heartbeats, leaves, snapshots
and stream opens share a separate 180-request account budget per minute by default. A stream
ends within 55 seconds, sends a keepalive every ten seconds and reconciles active topics every
15 seconds. It coalesces invalidations over 300 ms and keeps a single read in flight. Each read
renews authentication and admission. A slow consumer loses its stream after eight queued frames.
No database checkout or admission slot lasts through an idle wait.

A committed reply wakes readers of its Thread. Content supplies the latest readable contribution
key. Readers use it to check freshness when sorting. [Messaging](../messaging/delivery.md)
resumes from its applied cursor. PostgreSQL delivers transactional Inbox creation signals to a
dedicated listener connection. Acknowledgements and Messaging HTTP commits also wake other API
processes through Redis. Reopen with a fresh snapshot after a lost wake. Keep ordinary reads,
publishing and privacy saves available during Redis loss.

[Disclosure scenario](../../test/presence/authority.test.ts) ·
[Subscription limits and revocation](../../test/presence/service.test.ts) ·
[Cross-listener storage](../../test/presence/redis-stack.ts)

## Private play invitations

`POST /v1/presence/invitation` uses the [typed invitation contract](../../../../packages/operations/src/presence.ts).
It requires the Messaging grant, self account update authority and an accepted direct conversation.
Include `conversationId` and the caller's current `membershipId` in every request. Both accounts must be
active, admitted to Messaging and visible to one another. The mutual setting requires current reciprocal
follows and access to Following. Invisible status, either hidden list or either privacy revision changing
invalidates the original invitation. The panel gives no reason identifying a particular peer's settings.

- `inspect` shows the current offer, never its server. `offer` takes a game, build, mod list, positive seat
  count and a host with optional port or room code. These are player statements. There is one offer per
  conversation, even when the host reports more seats. The host can mark it `full`.
- Either side can `close` by invitation ID. Only the guest can `join`, with the exact ID, build and mod set.
  A mismatch leaves the offer open. A successful consume checks the pair again before disclosing the
  destination once. An uncertain join needs a fresh invitation. The game controls actual admission.
- One [Redis key](redis.md) per conversation expires after five minutes. Inspection reads one key. A
  mutation adds one compare and set. Cancellation, decline, acceptance and full status replace the private
  record with a short status for the remaining lifetime. A delayed action cannot consume a replacement.
  There is no server address in chat history, presence scopes, subscriptions or reconnects. Loss of Redis
  ends invitations. Losing permission prevents future disclosures. A copied address cannot be recalled.

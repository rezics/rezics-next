# Join a Realm by request or invitation

[Kernel Community](../README.md) · [Membership publication](membership.md) · [My Realms](my-realms.md) · [Account erasure](erasure.md#account-erasure)

[Realm settings](settings.md#discovery-reading-and-joining) define the supported combinations
of readership, discoverability and entry. For `approval_required`, accept applications or invite
a named account. For `invite_only`, use a named invitation. The recipient of a hidden invitation
opens the exact Realm UUID link while signed in to the named account.

A manager can still add a different account through `POST /v1/realms/{realmId}/members`.
Adding oneself always uses the self-join rule. A direct add needs no request or invitation.
Owners and moderators have independent role grants. Read access, a direct role, a follow,
a pending application and a favorable decision each leave the membership interval unchanged.

## Applicant and recipient

Use `GET /v1/realms/{realmId}/admissions/me` with an authenticated account and `realm:join`.
It returns the UUID, title, current join policy, the viewer's `entry` or null, `member` and
`settlement`. It exposes no other applicants, manager identities, private descriptions or content.
For a hidden Realm the only pre-membership disclosure is the bound account's live invitation
or its accepted decision while publication is in progress. The same UUID yields 404 for another
account, an expired invitation or a revoked invitation. A current hidden member also needs read access.

Send `POST` to the same path with an `Idempotency-Key` and one of these bodies.

| Action | Body | Result |
| --- | --- | --- |
| Apply | `{"action":"request","message":"I want to join the reading group."}` | `pending` for 30 days |
| Withdraw a request | `{"action":"withdraw","id":"…"}` | `withdrawn` |
| Accept an invitation | `{"action":"accept","id":"…"}` | `accepted`, with a workflow ID |
| Decline an invitation | `{"action":"decline","id":"…"}` | `declined` |

The optional message has a limit of 500 characters. Its only readers are the applicant and
current reviewers while the request is live. A decision clears the message. The authenticated
account supplies the target identity for every action on this path.

## Manager

`GET /v1/realms/{realmId}/admissions` requires current `realm:manage` and independent `realm:read`.
It returns `realmId`, `title`, `joinPolicy`, `items` and `next`. Each row names an admission ID,
the exact account ID, its current public identity when available, kind, message and time interval.
Compare the account ID even when handles or names match. Use `?cursor=…` until `next` is null.
A partial or empty page can have a continuation. A stale cursor requires restarting from the first page.

Send `POST` to this path with an `Idempotency-Key`. A manager may only act for another account.

| Action | Body | Result |
| --- | --- | --- |
| Invite | `{"action":"invite","accountId":"…"}` | `pending` for 7 days |
| Revoke an invitation | `{"action":"revoke","accountId":"…","id":"…"}` | `revoked` |
| Approve a request | `{"action":"approve","accountId":"…","id":"…"}` | `approved`, with a workflow ID |
| Reject a request | `{"action":"reject","accountId":"…","id":"…"}` | `rejected` |

There is one current request or invitation per Realm and account. Each replacement receives a
fresh admission ID. A reviewer can decide only the exact live entry of the right kind. A rejected
applicant may apply again. Bans use the independent [ban command](bans.md). A ban invalidates
a pending entry or an unpublished decision, including across unban and scheduled expiry.
Membership publication through another operation supersedes the outstanding entry.

## Confirmation and recovery

All four responses are private and uncached. A successful POST returns HTTP 200 with
`{id,state,workflowId}`. Only approval and acceptance return a workflow ID. Retry a lost response
with the same account, key and body. A replay can finish enqueueing the original operation.
Use a fresh key for a new intention. On conflict reload the current status or queue before deciding.
Never substitute a new admission ID into a decision the reviewer already confirmed.

| Own `settlement` | Meaning |
| --- | --- |
| `none` | No positive decision needs publication |
| `processing` | Await the workflow or retry an interrupted enqueue |
| `joined` | There is a current membership interval |
| `ended` | The recorded publication settled and membership has since ended |
| `failed` | No membership was published and work terminated or the enqueue grace elapsed |

Read the current membership after publication. A hidden Realm can return 404 when the invitation
has ended and membership is absent. Fresh authority and the ordinary membership limits still apply.

## Publication and work bounds

[Admission commands](../admission-write.ts) lock the exact Realm before reading or replacing the
account's current row. An approval binds the request and the manager's immutable membership
operation in one transaction. Issuing an invitation also records the manager's operation but
enqueues no work. Its recipient accepts the exact invitation before dispatch can begin.
[Join](../join.ts) uses the original manager's committed operation and workflow ID.
[Publication](../membership.ts) restores that initiator and rechecks management authority,
readability, policy, account reservation, ban and the exact decision under the Realm lock.
It consumes the decision once in the transaction that publishes membership and its transition proof.
The normal Accounts workflow handles reservation, release, recovery and the membership follow.

The Realm increments `admission_epoch` on changes to visibility, discoverability, join policy,
lifecycle or governance state. Changing a policy back never restores an earlier entry. Editing
ordinary metadata preserves it. Expiry uses the half-open interval from creation to expiration.
The current row is replaced in place. Old decisions cannot act on a later application.
Messages stay out of workflow inputs, receipts and events. Account erasure uses the admission
event to locate and delete the exact row and its message, including when the event arrives late.

A status read takes two bounded source observations of one Realm, one entry and its linked
operation, one membership and at most one workflow status per observation. A manager read takes
two keyset windows using the pending index on Realm, epoch, expiration time and admission ID.
Each examines at most 21 entries with one operation probe per candidate. Only the first 20
target accounts need account-state and public-identity checks. An invitation acceptance independently
checks its issuer before binding that identity to the locked source.
Identity checks run on released Realm connections and never refill the window. Cursors bind the
viewer, client, delegation, Realm, partition and admission epoch. Each command touches a fixed
number of keyed rows. No policy change walks the queue.

[Admission acceptance](../../../test/community/admission.test.ts) covers protected review, hidden
invitation disclosure, replay, cancellation, bans and policy changes. [Membership publication
tests](../../../test/community/membership.test.ts) cover a stale decision after reservation.

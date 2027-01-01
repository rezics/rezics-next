# Emergency access

Emergency access starts off. Both people need their own Vault profiles on the same sync server
with the same protection. Account vaults support read access. Takeover requires two independent profiles.
There is no subscription requirement. The server records profile IDs, scope, waiting period, request times
and decisions. Keys are sealed to the contact on a trusted client. The service is trusted to enforce
the waiting period, retain current decisions and deliver the correct encrypted envelopes.

## Choose a contact

1. Exchange the profile ID and both public keys shown in **Settings** over a separate trusted channel.
2. Choose **Settings → Emergency access → Invite emergency contact**. Enter their profile ID, choose
   a role and a waiting period of 7, 14 or 30 days. Review the scope and verify both keys before sending.
3. The contact opens Vault, reviews the invitation and the owner's keys, and chooses **Accept invitation**.
   Either person can withdraw before confirmation.
4. The owner reviews the contact and scope again, confirms access and chooses
   **Confirm contact**. This enables requests. To change the arrangement, revoke it and send a fresh invitation.

**Read one vault** lets a contact view and copy the selected vault's current items at release, including
conflicting versions, and later changes. This gives no editing rights. Independent shares retain their
own access, including any write or history permissions.

**Take over entire profile** releases authority to reset the Vault master password and act as the
owner across the synced profile. This includes private vaults, shared data and readable history.
The contact still needs a separate sign-in on a fresh installation. Their own account is used to
authorize that connection. The owner's account and separate vault destruction codes remain private.

After a takeover claim, choose **Set owner’s master password**. Enter your own master password and
choose a different password for the owner. The completed entry shows a **Delegation ID**. Keep your
own Vault intact. Use **Open a delegated profile** on an empty installation with that ID, the same
server, your own account and the new owner password. The reset is single-use. The original recovery
code stays valid. Review devices and sharing with the owner. A delegated session cannot add emergency
contacts or trusted recovery devices.

## Respond to a request

The contact chooses **Request access**. The database clock starts the waiting period in 24-hour days.
A request sends a sync hint to both people. A notice in the unlocked manager links to the request
and its earliest release time. Sync refreshes notices, including after a missed event. Once received,
they survive a restart offline. Check Vault regularly. A disconnected or closed app cannot deliver a new
notice until it reconnects and syncs. A server operator can connect an optional
[notification relay](../../services/vault/README.md#emergency-notifications) for independent alerts.
Only a configured relay can send mail or push messages. Review decisions inside Vault.

- **Cancel request** lets the contact stop the timer. **Deny request** does the same for the owner.
  A new request starts a full waiting period.
- The contact can choose **Claim access** after sync confirms the deadline has passed.
  The service checks the deadline again inside the transaction. Until the claim succeeds the owner
  can still deny the request. A successful claim remains visible to the owner.
- **Revoke emergency access** removes the arrangement, its envelopes and future access through it.
  A recipient may keep any keys, exports or data already obtained. After an unexpected release,
  review shared access and devices, and replace affected credentials.
- Opening **Emergency activity** loads recent decisions for either person, including completed
  and withdrawn arrangements. Choose **Load more** for older decisions. Changing settings requires a connection.

## Delivery and recovery

The owner signs each read-only grant with its invitation ID and recipient keys. Writers seal new
versions to confirmed contacts. Standby recipients are separate from active members and cannot read
through those grants. At release the server discards superseded envelopes, then publishes the new
access epoch. Revocation removes only that arrangement's grant and advances the epoch again.
A vault's destruction ends its read-only arrangements. Service recovery clears all restored
arrangements before admission, including pending requests and takeover transfers. Set them up again
after recovery. A portable backup cannot restore server authority.

The [read-only acceptance scenario](acceptance/emergency.mjs) uses two synthetic profiles, a private
database and the built web client. Run `bun run acceptance:emergency` in `apps/vault` for qualification.
It covers offline notice persistence, cancellation, denial, a premature claim, an overlapping item
share, a password changed while waiting, new items after release and revocation.

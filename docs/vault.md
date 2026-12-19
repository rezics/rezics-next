# REZICS Vault

A person can use Vault offline without an account. Sync is optional. A device commits an encrypted
operation locally before reporting success. An interrupted upload retries the same operation identity.
Each vault orders accepted batches independently. A delayed edit joins the timeline when accepted.
Keep every conflicting head until an explicit merge names the parents it replaces. A page of changes
ends at a whole commit. A locked client can receive ciphertext. Unlocking never depends on the network.

Native and browser SQLite and the IndexedDB fallback store one encrypted record per batch. Each
transaction checks the prior manifest before updating the changed records and cursor together.
A download saves encrypted pages with a separate cursor. Previously synchronized data stays available
while the transfer is incomplete. The incoming history stays out of all views and portable backups until
the final transaction installs the complete result. On restart, recheck the profile, server, owner and
access epoch before resuming. A changed grant or erasure starts a new scan. Disconnecting the profile
clears its download progress.

A stale writer reloads the winning version and must review its edit. Sequence gaps can represent
hidden commits. A missing local record stops loading. Opening a profile still loads all records into
memory, including encrypted attachments. An unlocked view can contain the full readable history.

History covers complete item contents, relationships, folders and trash. Choose a time or a commit,
review changes and restore by adding a new batch. Current authorization, revocation, spent recovery
codes, external validity and destruction always prevail. A new member gets current and future contents
by default. Sharing history is a separate choice. No credential, title, URL or relationship is needed
in server plaintext. Item identities, recipient keys, timing and traffic sizes are observable metadata.

The owner's separate destruction authorization binds the exact operation. Normal editing or account
recovery cannot grant it. A restored service must reconcile destruction before admission. Copies already
decrypted or exported by another person cannot be recalled. Keep a separately protected recovery copy.

## Roles and visibility

The local password or recovery code opens the profile on a trusted client. The account session can
retrieve ciphertext. Mutations additionally require the profile's signature over the device, request
method, target and body digest. Device revocation stops delivery, including streams, independently of
profile access on other devices. A signed, encrypted device name binds to its profile and device ID.
The ID and last connection time remain visible to the service. Losing a grant while a sync is in
progress refreshes membership and leaves unrelated device sessions intact. A master password change
replaces the protected profile key. It does not invalidate older exports, decrypted copies or a copied recovery code.

Each revision has its own random key. A recipient gets an envelope only for authorized revisions.
Compare both keys through a trusted channel before granting access. The owner signs recipient keys
and scope. Each encrypted revision includes the author's signature and the authority used to write it.
A recipient pins the owner on first sync. The service remains trusted to order and deliver commits,
enforce current membership and prevent replay of old grants. Withdrawing access stops future delivery.
Changing one grant leaves any independent overlapping access in place. A writable recipient who can
decrypt an item can also copy it. This release does not offer non-exportable delegated use of a password.

## Sync, conflict and recovery

The first device creates a local profile, saves the recovery code and separately stores a destruction
code for each vault. Connecting publishes that profile's vaults to the chosen server. Another device
pairs through the browser and unlocks the profile locally. The device can resume profile setup after
an interrupted connection using the session from that approval. The client seals the device session
to the profile and omits it from portable backups. While running, listen for change hints, poll every minute,
and catch up on unlock, foreground, reconnect, local edits or Sync now. The displayed timestamp is the
last successful round trip. A silent event connection expires after 25 seconds without a heartbeat
or change, so the client can reconnect before the next scheduled poll. A suspended app catches up
on resume. Retrying an interrupted batch keeps its identity. A locked session may pull ciphertext. New writes require unlock.

A new grant starts at the current heads and includes future edits. Trash markers carry no prior
secret. Resolving a conflict names all heads being replaced. A stale restore preview must be reviewed
again. Restore skips items with erased or unverifiable target values. When an item is absent at the
selected time, only a reader with full history for that item can treat it as a later creation and
move it to trash. Edits that cannot be published after access changes stay in a separate encrypted queue.
Recover them into a new private vault. Each retained edit becomes an independent item for review.
References to inaccessible source items can remain unresolved.

Export a protected copy outside the app. Import verifies the archive and its contents on an empty
device before changing storage. The archive includes encrypted content, version history, unsent work
and visible sharing metadata. A restore assigns a fresh device identity. Browser storage can be
cleared by the browser or the user. Keep an independent export even when using sync.

[Build the clients](../apps/vault/README.md) · [Run a sync service](../services/vault/README.md) ·
[Account pairing](../services/vault/identity.md) · [Qualification](goals/vault.md)

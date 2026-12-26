# REZICS Vault

Vault is available under [AGPL-3.0-only](../LICENSE). The [clients](../apps/vault/README.md),
[shared client and Rust core](../packages/vault/) and [sync service](../services/vault/README.md)
are in the same public repository. There are no subscription tiers or per-device, item or history
quotas. A self-hosted installation depends on the resources and request limits of its host.

A person can use Vault offline without an account. Sync is optional. Self-hosted sync can use an
independent OpenID Connect provider. [REZICS-hosted sync](../services/vault/identity.md#rezics-account)
is a closed beta. Each participant needs an active account and a direct Vault grant, including an
emergency contact using a delegated profile. The owner also needs current access for a takeover.
An invitation to share a vault cannot provide beta access. When access ends, the service rejects
existing approvals and sessions. A later grant requires new pairing. The device keeps local copies,
unpublished edits and offline backup and recovery.

A device commits an encrypted operation locally before reporting success. An interrupted upload
retries the same operation identity.
Each vault orders accepted batches independently. A delayed edit joins the timeline when accepted.
Keep every conflicting head until an explicit merge names the parents it replaces. A page of changes
ends at a whole commit. A locked client can receive ciphertext. Unlocking never depends on the network.

Native and browser SQLite and the IndexedDB fallback store one encrypted record per batch. Each
transaction checks the prior manifest before updating the changed records and cursor together.
On a new browser installation, missing file system APIs or an inaccessible origin directory
can select IndexedDB. Persist the first choice across tabs. A subsequent storage failure
must surface an error and leave the original database selected.
A download saves encrypted pages with a separate cursor. Previously synchronized data stays available
while the transfer is incomplete. The incoming history stays out of all views and portable backups until
the final transaction installs the complete result. On restart, recheck the profile, server, owner and
access epoch before resuming. A changed grant or erasure starts a new scan. Disconnecting the profile
clears its download progress.

A stale writer reloads the winning version and must review its edit. Sequence gaps can represent
hidden commits. Missing canonical rows stop loading. Verify record counts against the manifest on
open. Keep separate indexes for delivered history and unpublished edits, including offline-only vaults.
Store each verified summary under a local profile key bound to its log and revision. A local edit
commits the batch, index changes and manifest together. After a download, verify new revisions
in pages on unlock and checkpoint the derived index. Rebuild an incomplete index from the encrypted
log. Exclude indexes from exports.

Keep current titles, usernames, URLs, relationships and code settings available for offline search.
Opening a previously indexed vault reads those summaries without opening historical batches or
attachment bodies. Memory for browsing grows with current items and unresolved branches. Load full
values for selected versions and visible codes on demand. Locking discards the summaries and open
views and invalidates outstanding reads.

### Local profile identity

Each installation has one local Vault profile. Show its short ID and any paired account when
reviewing a login or choosing where to save. Provide the full ID in the unlocked profile menu.
An optional nickname identifies this local copy only. Seal it under the local index key with its
own context bound to the profile and device. Compare the prior value and manifest on writes.
Exclude it from sync, portable backups, tab titles and the locked interface. An unreadable
nickname falls back to the short ID and can be replaced or removed after unlocking.

Changing the browser account cannot retarget local edits. When a client detects a mismatch,
lock it and pause sync. Keep that warning through offline retries in the current session.
After explicit local unlock, require confirmation of the paused destination before saving
an item or creating a vault. Also require review if the profile details change during editing.
Disconnect clears the pairing session and locks Vault while preserving the local nickname.

### Login library

The bundled Browser manager opens **Logins** on its plain address. Standalone Vault keeps its
per-vault **All items** landing page. Both expose **Logins** above that scope. Search current
Login, Password and Website summaries across readable vaults. Use the parsed host and port for
website matches. Exclude URL credentials, paths and queries from this index. Keep searches and
selections in the unlocked manager only. Selecting a result opens the source vault and item
together. A conflict opens the item’s version review. This library grants no website access.

Use the same field requirements for **Incomplete logins**, manual editor guidance and
website matching. Check only the saved HTTPS origin, a nonblank username and the
password presence flag on a single current Login summary. Never infer HTTPS from a
bare host. Keep manual saves available. Keep conflicts, deleted items, other item types
and site policy separate. Completing the fields does not establish that the credential
works, authorize a website or fill a form.

Browser Logins and Settings share the installation’s encrypted site exceptions. Only a
single current Login with an explicit HTTPS origin can offer an exception change from
its details. This is a profile preference across all matching accounts, independent of
write access to an item. Exclude delegation. Show the origin and local profile for review.
A matching active website request owns its own controls. Confirm both blocking and
allowing in the site panel, login details and Settings. Blocking drops pending site edits,
reviews and saved-login shortcuts. Allowing restores ordinary review only. Keep manual
item access available even if the exception list cannot be read.

A dormant manager can miss both a block and its removal. Each block stores a fresh
random ID and the preceding block ID in the same local manifest as the sealed list.
Allowing removes the origin and leaves those two opaque IDs unchanged. Keep them
out of sync and portable backups. Preserve an unrelated site's review only when the
new snapshot accounts for a single intervening block on a different origin. If the
change is ambiguous, clear the site review and unsaved site draft. Never discard a
manual edit for this reason. Recheck durable access before opening a selected login
for filling and again immediately before sending it to the original document.

The destination chooser serves both site requests and manual creation. Check the current profile,
access epoch, write rights and readers before opening the editor. Site requests additionally
require the live request and permitted origin. An in-page navigation command waits for an open
item editor to close. Session boundaries still clear drafts.

A page request can end during editing or while a save is in progress. Keep the unlocked
draft bound to the original origin and vault. Show when only saving to Vault remains
available and remove sign-up guidance. Check durable site exceptions and current access
before writing. After saving, check the original request again. If it ended, confirm the
save for the original site separately from any newer request, even on the same origin.
Never transfer a shortcut or consent to the new page.

Keep unresolved versions out of site filling. Match only readable, live Login summaries
for the exact origin with current item or vault access. Count a conflict once per item,
even if several branches match. For site creation, include matching conflict usernames
in the separate-login decision and recheck profile, vault, epoch, audience, access and
the set of current versions before saving. Show other addresses only after the user opens
the item in the manual library. A merge grants no website action. Recompute the ordinary
choices from the resulting single version, including its current HTTPS origin.

Keep deleted logins separate from fill and edit choices. On an explicit site request,
show matching Trash summaries for that exact HTTPS origin, including deletion times
and IDs for repeated names. Search the original vault’s Trash by item ID as well.
Login, Password and Website addresses in summary lists and indexes use the host and
port only. A deleted summary can identify a login without a recoverable password.

Restore from the site only on explicit confirmation for one writable personal login.
Check profile, site exceptions, audience, epoch and the single current deleted revision
again before saving the recovered full item under its original ID. Exclude delegation,
other readers and standby contacts. Restoring into a shared vault could expose a password
to newer members without history. A restored login can only offer a separate review
of that exact active child revision within the current request. Apply ordinary fill checks.

A password-only update starts with an empty field on a single writable HTTPS Login. Bind
the selection to its profile, vault, item, revision, origin, username, folder, access epoch
and audience. Check the current selection again after reads. Append a revision using the
current full item with only the password replaced. Saving never fills the site.

After a site edit or password update, **Review updated login** returns to the saved
account for sign-in. Bind the shortcut to the same live request and exact writable
child of the selected revision. Recompute eligibility from current summaries. Keep
the ordinary chooser available and require separate **Fill login** consent. Undo
and recovery confer no shortcut. For identical account labels in same-name vaults,
show both item and vault IDs. Allow search terms to include either ID prefix starting
at eight characters.

Keep password results and undo attached to the selected item while its revision reloads.
Use the encrypted summary index to follow distinct credential versions, 25 at a time.
An edit that keeps the same password and matching scope retains the opaque version ID. A rotation
or explicit restore starts a new version. The index links directly to the previous visible version,
even after hundreds of note edits. A hidden or erased parent, deletion, account change, different
origin, author change or merge stops the shortcut. Discard derived pointers and rebuild them on a
new visibility generation.

**Recover password** offers dates for the selected account, without displaying old values. Resolve
the exact current and earlier records only after confirmation. Update just the password, retain all
other fields and offer no website action. Site shortcuts require a writable personal login with no
other readers, standby access or delegation. Inspect other changes in History.

Keep sign-up and returning-login consent separate. A new site login can offer sign-up for
its initial saved revision during the same live document request. A rejected sign-up may
start a fresh request. Offer another sign-up review only after the user generates a new
password in the site’s password-only editor and saves it unchanged. Bind the offer to
the exact replacement revision with the selected login as its only parent. Never carry
it across requests or offer it for typed edits, undo or an existing stored password.
Keep generator options local to the draft. Only an explicit generation changes the draft.
Recheck revision, profile, readers, origin and authority before filling.
Sign-up requires explicit username or
email and new-password hints, and can repeat the password in a second new-password field.
Reject incompatible roles or nonempty inputs before writing any field. Check emptiness with
native constraint validation on detached controls. Never read input values or submit a form.

### Folders and Authenticator

Folders are ordinary versioned items. Keep parent links inside a vault, reject moves into descendants
and require users to move children before deleting a folder. Retain access to visible items when a
share omits its parent or concurrent moves create a cycle. Browse the folder library or open a
folder to see its immediate children. A folder’s code count also includes its descendants.

Open Authenticator directly with `#authenticator`. The address carries no item, account or folder
identifiers. When setup requires a first vault, return to Authenticator after the destruction code
is acknowledged. Use the new vault as the default destination for the first code. Show current standalone TOTP records and codes attached to other items across every
readable vault. Exclude trash, erased values and unverified revisions. Distinguish conflicts,
same-name accounts and same-name folders by version and path. Search and filter offline. Keep a
code with its source item when moving, editing or sharing it. Only the visible page needs setup
keys. Hiding the codes drops them. Opening a login from the grid also requires its full details.

### History and attachments

History covers complete item contents, relationships, folders and trash. List 50 batches per page.
Use local delivery positions to index the set of live branches between successive edits to an item.
Resolve each selected point against the accepted prefix and any applicable pending edits. Invalid
edges cannot hide a verified parent. Erased markers keep their edges. A commit selection keeps its
identity across sync. A time selection keeps its cutoff. A date in a synced vault selects the latest
accepted commit recorded at or before that instant. Show pending edits in a separate list and
preserve their creation times after acceptance. An offline-only vault uses durable local order
and the device's creation time. Each timeline covers one vault.

Undo targets one operation. Restore its immediate parents or move its new items to trash. Preserve
later edits, unresolved branches and unavailable items. Compare an entire earlier point to the current
vault separately. Whole-vault restoration keeps items created later unless the user explicitly
includes them. Never recover a passkey through ordinary item history. Adding a new commit leaves all
available earlier versions intact.

Show each destination and its current readers and standby recipients before publishing restored
material. Anyone who might gain an old value requires explicit confirmation. Bind the decision to
the source, scope, parent revisions, profile, owner, protection boundary and recipient keys. Include
the accepted prefix for whole-vault decisions. Recheck after preview, before queue delivery and in
the commit transaction. Stop a stale restore and retain its encrypted draft for private review.
Current authorization, revocation, spent recovery codes, external validity and destruction always
prevail. A new member gets current and future contents
by default. Sharing history is a separate choice. No credential, title, URL or relationship is needed
in server plaintext. Item identities, recipient keys, timing and traffic sizes are observable metadata.

Keep attached files available offline as separate encrypted 256 KiB chunks. An attachment has a
stable ID and immutable versions. Replacing the bytes, restoring a file or copying across protection
boundaries creates a fresh version and key. Authenticate the vault, item, file version, attachment ID,
length and chunk position. Bind the ordered ciphertext digests and file version to each signed revision.
An edit that retains its direct parent's file can reuse the encrypted chunks within the same item.
Verify downloaded ciphertext even while locked. Resume missing parts independently and publish
the complete object with its commit. Each read needs a live envelope for the requested revision.
Erase the bytes with their last reference, even when the original upload was erased first.

The owner's separate destruction authorization binds the exact operation. Normal editing or account
recovery cannot grant it. A restored service must reconcile destruction before admission. Copies already
decrypted or exported by another person cannot be recalled. Keep a separately protected recovery copy.

## Roles and visibility

A device key, optional local password or recovery code opens the profile on a trusted client. The account session can
retrieve ciphertext, ask an enrolled device for help and cancel its own request. Vault and access
mutations additionally require the profile's signature over the device, request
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

## Device unlock

Offer **Use my device lock** first on supported hosted installations and **Use a separate master
password** as an explicit choice. Keep standalone offline creation and independent OIDC sync.
After [Account sign-in](accounts.md#passwordless-accounts-and-device-approval), a previously enrolled
installation opens its matching profile within the platform's unlocked window. Avoid another REZICS
prompt. Honor local verification when the system requires it. Explicit lock, device lock, idle timeout,
sign-out and account switch close views, clear in-memory secrets and stop autofill. A refreshed session
cannot undo a lock. Explicit device unlock remains available offline.

Generate a random profile key on the client. Store a separate locally protected wrapping on each
installation. Device-only profiles have no password wrapping. Never synchronize local wrapping keys,
approval secrets or sessions in a backup. Prefer device-only Keychain and Secure Enclave, hardware-backed
Android Keystore or TPM protection. Web may use a dedicated Vault credential with WebAuthn PRF plus
an installation-local key. Keep PRF output local even during WebAuthn response serialization. Never
accept a synced login passkey as the only decryption key. On unsupported installations offer temporary
approved access or a separate master password. Do not silently fall back to unprotected disk storage.

Confirm the independent RV1 recovery copy outside Vault. Verify local reopen and recovery before
removing password protection. Conditionally replace the synchronized protection state and preserve
unpublished edits, history and independent grants. Stale offline writes cannot silently reinstate an old
wrapper. Previously exported archives and offline devices retain their old unlocking paths.

On another installation review Account sign-in, Vault delivery and approval rights separately. Keep
approval rights off by default. A phone authorized for both can approve the first two in one interaction.
Bind the recipient's ephemeral key, profile, server, account, installation, requested permissions, expiry
and pairing transaction to the review. Require fresh local verification on the approving device. Seal
the profile key only for the reviewed recipient. Recheck session, grants and revocation on redemption.
Cancel on account change, denial or expiry. An Account-only approval leaves Vault locked. A reader's
profile signature cannot authorize its own promotion or a change to recovery authorities. Require
installation possession in addition to the session for sync reads, writes, renewals and stream opening.
A locked installation may still sync ciphertext. Device revocation stops future delivery. Review
released secrets and replace compromised credentials after theft.

Third-party authenticator setup keys travel with their items by default. Show this when setting up
standalone codes or attaching them to a login. Offer device-only storage and warn that losing the
installation loses the key. In this mode, keep the key encrypted outside the revision log. Sign and
sync only an opaque reference alongside the other fields and code settings. A backup, share or device
transfer carries no local key. Show an unavailable code on installations that lack the key. Require
fresh entry to switch back to portable storage. Earlier copies and history can still generate codes
until the provider rotates that key. Never use a code inside Vault as its own independent approval.

## Recovery authority

Account controls pairing, the local device or optional master password unlocks the profile, and
a vault's destruction code authorizes erasure. Saving the independent
profile recovery code requires confirming the last four characters. Account recovery restores
the original account's pairing ability. It cannot supply a profile key. On a replacement device,
pair to the original account and server before using that code. Offline recovery instead requires
a local profile or a portable backup. Restoring with a code verifies the archive before saving
a new device or password wrapper. Without any decryption path, explain that the old data cannot be recovered. Keep the original archive and the code in separate places.

A device can opt in to [trusted recovery](../apps/vault/README.md#trusted-devices).
In separate password mode, enrollment requires a master password check and a different approval passphrase. The installation
keeps two random keys protected by that passphrase. One signs approvals, the other opens a separate
server-held encrypted copy of the profile key after fresh account pairing on that installation.
The service knows the verification key and enrollment ID. The device private material stays out of
portable backups. Deleting an enrollment disables further release, removes its server-held wrapper
and cancels its outstanding deliveries.

Another device can ask for help with a fresh account approval. The requester holds an ephemeral
private key in memory. The approving client checks a comparison code bound to both the profile
and request, requires fresh device verification or the independent approval passphrase, and signs a delivery sealed to the requester.
Only that pairing session can claim the envelope, once. Polling provides readiness alone.
Signing out either installation cancels an unclaimed delivery. A lost response requires a new
request. The maximum lifetime is ten minutes or the earlier combined Account review deadline. A successful reset
preserves the profile key and local edit queues, compares and replaces the server's previous
protection state, invalidates pending requests and leaves the original recovery code usable.

[Emergency access](../apps/vault/EMERGENCY.md) is optional. Invitation, acceptance, owner confirmation
and a timed claim are distinct steps. Server time governs the waiting period. The owner can deny
until the claim commits. A read grant covers current and future versions of one vault. Full takeover
can replace the synced profile protection, then authorize a separate installation through the contact's
own account. The service checks that delegation on every request. It grants no REZICS Account session
for the owner. The service must enforce withholding of sealed keys before release. An administrator
and the designated contact acting together are outside that guarantee. Revocation cannot retrieve a
released key. No tier or subscription controls these paths.

## Sync, conflict and recovery

The first device creates a local profile, saves the recovery code and separately stores a destruction
code for each vault. Connecting publishes that profile's vaults to the chosen server. Another device
pairs through the browser and unlocks the profile locally. The device can resume profile setup after
an interrupted connection using the session from that approval. The client seals the device session
to the profile and omits it from portable backups. While running, listen for change hints, poll every minute,
and catch up on unlock, foreground, reconnect, local edits or Sync now. The displayed timestamp is the
last successful round trip. One request checks the profile, available vaults and paired devices.
The server sends an immediate hint when the event stream opens. After five seconds without data
the client checks for changes directly and reconnects. Slower connections get up to 25 seconds on
later attempts. A running stream times out after 25 seconds without data. A hint during an active read
requests another round. An online or resume event replaces the background connection and starts a
fresh read. A history page can take longer than 30 seconds if bytes keep arriving. Uploads
get at least 30 seconds. For large requests the client budgets one second per 32 KiB of
encoded data plus ten seconds for the reply. A slower connection can still time out.
Retrying an interrupted batch keeps its identity. A locked session may pull ciphertext.
New writes require unlock.

An offline queue can send several edits in one request. Each edit retains its own sequence,
recorded time and audit entry. When a new write follows the last known sequence, the device
keeps its ciphertext with the server's recorded time and only its own key envelope. It can
reopen the history offline without downloading the same files again. If another writer took
the next sequence, the device reads from the last complete point before saving the result.
If one edit is refused the server rolls back the group. The
client can then isolate the rejected work and publish the rest. A lost response is reconciled
by operation ID on the next read. History downloads count only commits and bytes visible to
the recipient. Overlapping grants deliver a revision once. A page can skip hidden intervals
and keeps a large commit together even when it needs its own page.

When a browser hides the page or a mobile WebView reports suspension, cover the manager and its
dialogs and remask revealed values. Check the five-minute idle deadline before uncovering the page.
A brief switch can preserve an unsaved draft in the running app. In an item or password
editor, warn during the last idle minute. User interaction renews the idle window. Layout
scrolling, the warning itself and returning from suspension cannot renew it. A website
request always retains its separate deadline.

Locking discards open editors and website requests. Even when already locked, a native
device-lock signal resets unfinished unlock fields and cancels a pending website request.
On return to the same profile in the same running manager, explain an interrupted edit
or website request. Keep only the interruption category in memory. Never reopen an item,
retain a draft or reuse confirmation. Discard the notice if the local profile, installation
or delegated identity changes.

Android Overview can display a live window. Cover it on focus loss, even while the app is running.
On Android 13 and later also [disable saved task snapshots](https://developer.android.com/reference/android/app/Activity#setRecentsScreenshotEnabled(boolean)).
Leave manual screenshots available. Other systems can capture a preview before the app receives
the event. An OS can terminate the process while suspended.

A new grant starts at the current heads and includes future edits. Trash markers carry no prior
secret. Resolving a conflict names all heads being replaced. If another device edits an item
while its editor is open, keep the draft and review the latest versions with secrets masked.
The author can keep the new versions separate or merge all reviewed versions. Another incoming
change resets that decision. A stale restore preview must be reviewed
again. Restore skips items with erased or unverifiable target values. When an item is absent at the
selected time, only a reader with full history for that item can treat it as a later creation and
move it to trash. Edits that cannot be published after access changes stay in a separate encrypted queue.
Keep each batch intact, including all revisions of a restore. Later batches that reference a blocked
revision through a parent or restore source stay with it. Unrelated batches continue to sync.
Recover them into a new private vault. Each retained edit becomes an independent item for review.
References to inaccessible source items can remain unresolved.

Export a protected copy outside the app. The v3 JSON archive streams batches and encrypted chunks
one record at a time, including each file version once. Import on an empty device authenticates the full archive before staging records,
then verifies each revision and attachment before promoting the copy in one transaction. The archive includes encrypted content, version history, unsent work
and visible sharing metadata. A restore assigns a fresh device identity. The Android
[backup rules](https://developer.android.com/identity/data/autobackup) disable automatic backup and
exclude private app data from phone transfers to keep the paired device identity and its upload
queue on one installation. Export any unpublished work before changing phones.
The browser or the user can clear browser storage. Keep an independent export even when using sync.

An unlocked installation can check a selected file against its current profile without reading
any passwords, opening a second session, staging records or changing the local store. Read the
authenticated archive through its final record before reporting scope. Stop on lock, cancellation
or profile change. A successful check confirms file integrity and profile identity. It cannot
confirm that a recovery code works, that every edit is present or that restoration will succeed.
Use a fresh installation for an end-to-end restore. Keep an independent older copy during the check.

### Scheduled personal copies

[Automatic backups](../apps/vault/README.md#automatic-encrypted-backups) write the same portable
archive to a user-selected directory on desktop, Android, iOS and browsers with directory permissions.
Keep the schedule and folder grant on the installation. Start disabled, save immediately on opt-in
and catch up once when the visible unlocked manager resumes. Keep older copies on permission or
write failure. Compare each explicit action with the displayed schedule after acquiring the
installation lock and reading storage. A late picker result cannot restart a disabled schedule
or replace a different manager’s selection. Refresh after a missed change or cancellation.
On a folder change keep only the prior successful save time until the first new copy succeeds.
Never fall back to writing to the old folder. A failed picker leaves the current plan unchanged.
The user controls retention and replication outside Vault. Exports contain no pairing
tickets, trusted-device keys, folder permissions or server authority. Restoring sync service data
requires the [separate database and journal procedure](../services/vault/README.md#recover-the-service).

## Master passwords across devices

Changing the master password works offline. Use the new password on this device immediately.
Save the last synchronized protection version with the change. Leave the old
wrapper out of local retry metadata and new exports. When the server still has that version, an
unlocked device publishes the new wrapper with a conditional write. A matching wrapper on the
next read acknowledges a lost response. Item history and the recovery code stay unchanged.

When two devices change the password independently, keep the local password until the user
chooses. Keep exchanging items and report their status separately. To adopt the synced password,
verify it locally. To publish this device's password, confirm the synced password or recovery
code, then confirm the device's password. Bind the decision to both versions. Another change
invalidates the decision, even if it arrives between confirmation and publication.

An installation that was closed during a password change can unlock offline with its last local
password. To use the updated password immediately, approve a fresh connection to the saved server
with the original account. Match the profile and verify the new password locally before replacing
the saved wrapper and session in one transaction. Keep unpublished items. This path is unavailable
while a local password change is pending. Unlock with the device's password or use recovery first.

[Build the clients](../apps/vault/README.md) · [Run a sync service](../services/vault/README.md) ·
[Account pairing](../services/vault/identity.md) · [Qualification](goals/vault.md)

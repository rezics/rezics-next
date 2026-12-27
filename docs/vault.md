# REZICS Vault

Vault is available under [AGPL-3.0-only](../LICENSE). The [clients](../apps/vault/README.md),
[shared client and Rust core](../packages/vault/) and [sync service](../services/vault/README.md)
are in the same public repository. There are no subscription tiers or per-device, item or history
quotas. A self-hosted installation depends on the resources and request limits of its host.

## Protection and sign-in

An eligible user signs in to REZICS Account and starts in **Personal**. Create that vault once
per account profile. A first save requires no Vault passkey, password, recovery kit or device
enrollment. Honor Account's own security policy. The hosted manager and bundled browser can
approve their installation through a matching signed-in session. Other hosts display a device
code for approval. Keep setup for additional protection outside the first-save path.

| Profile | Access on a replacement device | Who can recover the key |
| --- | --- | --- |
| Account | Sign in to the same eligible account | Hosted Sync has custody of separate content and signing secrets |
| Independent | Pair the same account, then use a local protection method, an enrolled approver or the saved RV1 code | The user and explicitly authorized recovery devices or contacts |
| Local | Import a protected copy or pair with the chosen self-hosted server | The same independent protection rules apply, even without an account |

Use one profile and key identity per protection domain. Each can own several vaults. Bind a
profile's address to its domain and both public keys. Check that binding on every recipient,
directory and backup. Keep grants, devices, organization, recovery, exports and sync sessions in
their original domain. A profile switch locks the old installation. It never moves old ciphertext,
history or readers into a new trust relationship. A backup password on an account profile
leaves hosted recovery enabled. Choose independent protection before saving material that must
stay outside hosted custody. Removing a copy cannot retract secrets already disclosed elsewhere.

**Trust boundary.** With its database and custody keys the hosted service can read account
vaults and sign for their owners. Separate the two keys and keep both outside database backups.
For independent vaults, generate key material on the client. Account recovery and both custody
keys together provide no decryption path. This guarantee assumes trustworthy client software,
verified recipient keys, protected devices and strong independent recovery material. An operator
who can replace a Web client could capture secrets as the user enters them. For independence
from the Web delivery channel, use a separately verified installed client. A compromised
endpoint, authorized recipient or old export can retain plaintext. Sync can observe delivery
metadata and delay or withhold updates.

[Hosted sync](../services/vault/identity.md#rezics-account) is a closed beta. Each participant
needs an active account and direct Vault grant, including an emergency contact. An invitation
cannot provide beta access. The owner also needs current access for a takeover. Loss of access
invalidates approvals and sessions. A later grant requires new pairing. Encrypted local copies
and unpublished edits remain. Without a previously prepared offline method an account profile
needs renewed access to open them. Local use is available without sign-in. Self-hosted sync
uses independent protection and its own OpenID Connect provider.

## Trusted host status

An authorized host can call [`vaultStatus(client.snapshot())`](../packages/vault/README.md#observe-an-existing-session)
from `@rezics/vault/view` without opening the manager. Keep the [client](../packages/vault/src/client.ts)
and its snapshot inside that host. A snapshot can include account identities, entry
summaries, recovery requests and error text even when no item is open. Pass only the
four fields below to a local status consumer.

- `local` identifies startup, setup, a locked profile, an open profile or a delegated session.
- `canBrowse` means the current session already has at least one visible local vault.
  A delegated session stays within its existing scope. With no visible vaults, a pending
  first download calls for `wait`. Once the download finishes, an empty profile calls for `review-vaults`.
- `sync` reports the client's last sync state, or `unknown` before startup or for an
  unrecognized state. A locked device can receive ciphertext. After an account change,
  explicit local unlock can restore browsing while sync stays paused.
- `next` gives one suggested step. Read status again after it. For example, a locked
  independent profile with a local password can report `locked`, `false`, `synced` and `unlock`.

| `next` | Host response |
| --- | --- |
| `wait` | Observe the next client notification. Allow cancellation. If progress stops, review Sync in Vault. |
| `setup`, `sign-in`, `check-account` | Let the person [choose protection or check the paired account](../apps/vault/profiles.md). Keep edits with the original profile. |
| `unlock`, `recover`, `device-approval` | Return to [Vault's unlock or recovery flow](../apps/vault/recovery.md). Leave verification and code comparison there. |
| `reconnect`, `review-sync` | Wait for connectivity or inspect Sync in Vault. Local browsing can continue where available. |
| `review-unsent`, `review-password` | Let the person review isolated edits or [competing password changes](#master-passwords-across-devices) in Vault. |
| `review-vaults` | No local vault is visible. Review the profile and its vaults before choosing what to create or connect. |
| `none` | No follow-up is indicated by this snapshot. |

Status conveys no authority over an item, site or destination. Recheck the current session
and grants for each operation. Keep [provider verification](../apps/vault/PROVIDERS.md),
[site consent](../apps/vault/AUTOFILL.md) and recovery decisions in their original flows.

## Storage and delivery

A device commits an encrypted operation locally before reporting success. An interrupted upload
retries the same operation identity.
Each vault orders batches by acceptance, including delayed edits. Keep conflicting heads until a
merge names the parents it replaces. Page at commit boundaries. A locked client can receive
ciphertext. Local unlock works offline.

Native and browser SQLite and the IndexedDB fallback store one encrypted record per batch.
Check the prior manifest and commit changed records and cursor together. On first use, browsers
can choose IndexedDB if file system APIs or the origin directory are unavailable. Persist that
choice across tabs. Report later failures without switching databases.

Stage encrypted downloads with their own cursor. Until the final transaction installs the complete
result, show and export only previously synchronized data and local edits. On restart recheck
profile, server, owner and access epoch. A changed grant or erasure requires a new scan.
Disconnecting clears progress.

A stale writer reloads the winning version for review. Hidden commits can leave sequence gaps.
Stop on missing canonical rows. On open check counts against the manifest. Even for offline-only vaults, index
delivered and unpublished revisions separately. Bind each verified summary to its log and revision
under a local profile key. Commit local batches, indexes and manifest together. After download,
verify new revisions in pages on unlock and checkpoint the derived index. Rebuild absent, partial
or incompatible indexes from the encrypted log. Exclude indexes from exports.

For authenticated history and imports, validate passkey fields and the original relying party’s
binding to its canonical HTTPS origin. Suffix changes preserve the revision, parents and relying
party. Never index eligibility or authorize signing from a summary. Check current public and
private suffix rules on new passkey writes, provider matching, registration and assertion.

Search current titles, usernames, URLs, relationships and code settings offline from summaries.
Opening an indexed vault reads no historical batches or attachment bodies. Browsing memory scales
with current items and unresolved branches. Load selected versions and visible codes on demand.
Locking discards summaries and open views and invalidates outstanding reads.

### Local profile identity

Hosted Web and the bundled component isolate browser accounts and protection choices in
separate stores. Standalone installations keep a separate account, independent and local slot.
An occupied account slot stays bound to its original identity until explicitly cleared.
Show its nickname or short ID and any paired account when
reviewing a login or choosing where to save. Provide the full ID in the unlocked profile menu.
An optional nickname identifies this local copy only. Seal it under the local index key with its
own context bound to the profile and local copy. The copy ID stays on that installation.
Revoking a sync device rotates its delivery identity while preserving local names, site
exceptions and custody of separately saved destruction codes. Import creates a new copy ID.
Compare the prior value and manifest on writes.
Exclude it from sync, portable backups, tab titles and the locked interface. An unreadable
nickname falls back to the short ID and can be replaced or removed after unlocking.

Changing the browser account cannot retarget local edits. When a client detects a mismatch,
lock it and pause sync. Keep that warning through offline retries in the current session.
After explicit local unlock, require confirmation of the paused destination before saving
an item or creating a vault. Also require review if the profile details change during editing.
Disconnect clears the pairing session and locks Vault while preserving the local nickname.

### Login library

A **Login** is an account. Keep its title, address, username, notes, files and links together.
Create each password, passkey, authenticator and recovery-code set as a separately versioned
item. Other keys and certificates can also link to a login. A form that creates a login with
a password and authenticator writes all three in one operation. Keep the minimal account
context on each method so a password-only reader can use it. No link conveys authority.
A passwordless login is valid. Multiple methods of the same type remain separate choices.

Only one current matching password may appear inline with the login. Changing the account
address or username never retargets a credential. Check the credential's own username and
HTTPS origin against a visible account before filling. Suppress ambiguous, deleted or mismatched
accounts. When an item-only grant omits the account, match the granted credential itself.
Require review for every website action. See [website providers](../apps/vault/PROVIDERS.md)
for supported platforms and platform-specific registration, verification and cancellation.

The bundled Browser manager opens **Logins** on its plain address. Standalone Vault opens
**All items** in the selected vault. Search readable summaries across vaults by title, account,
vault, folder and host with port. Exclude URL credentials, paths and queries from this index.
Keep searches and selections in the unlocked manager. Open a result in its source vault. Route
conflicting versions to review. **Incomplete logins** and manual guidance use the saved HTTPS
origin, username and credential presence. Never infer HTTPS from a bare host or contact the
site to check a saved login. Manual-only items can stay incomplete.

Browser Logins and Settings share the installation’s encrypted site exceptions. Only a
single current account or linked password with an explicit HTTPS origin can offer an exception change from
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

Keep unresolved versions out of site filling. Match only readable, live linked passwords
for the exact origin with current item or vault access. Count a conflict once per item,
even if several branches match. For site creation, include matching conflict usernames
in the separate-login decision and recheck profile, vault, epoch, audience, access and
the set of current versions before saving. Show other addresses only after the user opens
the item in the manual library. A merge grants no website action. Recompute the ordinary
choices from the resulting single version, including its current HTTPS origin.

Keep deleted logins separate from fill and edit choices. On an explicit site request,
show matching Trash summaries for that exact HTTPS origin, including deletion times
and short references for otherwise identical summaries. Search the original vault’s Trash by item ID as well.
Login, Password and Website addresses in summary lists and indexes use the host and
port only. A deleted summary can identify a login without a recoverable password.

Restore from the site only on explicit confirmation for one writable personal login.
Check profile, site exceptions, audience, epoch and the single current deleted revision
again before saving the recovered full item under its original ID. Exclude delegation,
other readers and standby contacts. Restoring into a shared vault could expose a password
to newer members without history. A restored login can only offer a separate review
of that exact active child revision within the current request. Apply ordinary fill checks.

A password-only update starts with an empty field on a single writable HTTPS
password method. Bind
the selection to its profile, vault, item, revision, origin, username, folder, access epoch
and audience. Check the current selection again after reads. Append a revision using the
current full item with only the password replaced. Saving never fills the site.

After a site edit or password update, **Review updated login** returns to the saved
account for sign-in. Bind the shortcut to the same live request and exact writable
child of the selected revision. Recompute eligibility from current summaries. Keep
the ordinary chooser available and require separate **Fill login** consent. Undo
and recovery confer no shortcut. For identical account labels in same-name vaults,
show both item and vault references. Start with eight searchable characters and extend the prefix
to distinguish choices. Keep the same reference in review, reveal its full value on hover or
focus and copy the full value on activation. Allow search by prefix or full ID.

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

### Organization and Authenticator

Item type describes the content. Categories and saved filters are views over currently
readable items. A missing passkey in a view means only that none is visible. Use one optional
folder and any number of tags per scope. Keep a favorite and saved searches private. A personal
folder, tag or favorite works even on a read-only share. Store these records in a separate
owner-only encrypted log identified by the active profile. Include it in sync and backups,
outside the list of user vaults. Forbid grants on this log. A shared folder or tag belongs to
the team's log and needs vault-wide write authority. Neither grants access to its contents.

Version labels, placements and individual tag memberships independently. A label edit never
revises a password or file. A new item and its initial personal placement commit locally
together. Keep unseen concurrent tag additions when removing observed memberships. Surface
incompatible moves and cycles for repair without hiding the affected items. Reject a move
into a descendant and require an empty folder before deletion. Removing a tag preserves the
items. A filter that required the removed tag must not start returning unrelated items.

Open Authenticator directly with `#authenticator`. The address carries no item, account or folder
identifiers. When setup requires a first vault, return to Authenticator after the destruction code
is acknowledged. Use the new vault as the default destination for the first code. Show current
standalone and linked TOTP records and codes attached to other items across every readable vault.
Exclude trash, erased values and unverified revisions. Distinguish conflicts, same-name accounts
and same-name folders by version and path. Search and filter offline. A linked authenticator has
its own placement and readers. An embedded code follows its item. Only the visible page needs setup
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

Undo targets one operation. Restore its immediate parents or move its new items to trash.
Preserve later edits, unresolved branches and unavailable items. In a historical view use the
relationships and shared locations from that point. The final review identifies each resulting
branch by its saved title and account, including a change of website. Keep private URL paths
out of the recipient list. A field restore can bring back a title,
notes, custom fields, links or an attachment while keeping the other current values. A password
rotation has its own history. Restore a password separately. A whole-vault preview keeps later
creations unless explicitly included. Restoring appends a commit and preserves prior versions.

When moving an account to Trash, review which related items will move with it. Only methods
deleted in that same operation qualify for grouped return. Never recreate a removed passkey
through Trash, Undo or time travel. Preserve live passkeys and spent recovery codes. Removing a
credential locally cannot invalidate a registration at its website.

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

A fresh authorized account session can release only its account-managed keys. In the independent
domain a session can retrieve ciphertext, ask an enrolled device for help and cancel its own
request. Local verification, an authorized device or independent recovery must supply the key.
Vault and access
mutations additionally require the profile's signature over the device, request
method, target and body digest. Device revocation stops delivery, including streams, independently of
profile access on other devices. A signed, encrypted device name binds to its profile and device ID.
The ID and last connection time remain visible to the service. Losing a grant while a sync is in
progress refreshes membership and leaves unrelated device sessions intact. A master password change
replaces the protected profile key. It does not invalidate older exports, decrypted copies or a copied recovery code.

Each revision has its own random key. A recipient gets an envelope only for authorized revisions.
Offer recipients from existing non-emergency shares in the selected vault. For emergency
invitations, use the owner's vaults. Resolve the exact profile on review, including for a new
recipient, and never carry permissions from an earlier grant. Compare both keys through a trusted
channel before granting access. The owner signs recipient keys
and scope. Each encrypted revision includes the author's signature and the authority used to write it.
A recipient pins the owner on first sync. The service remains trusted to order and deliver commits,
enforce current membership and prevent replay of old grants. Withdrawing access stops future delivery.
Changing one grant leaves any independent overlapping access in place. A writable recipient who can
decrypt an item can also copy it. This release does not offer non-exportable delegated use of a password.

## Device unlock

After [Account sign-in](accounts/sign-in.md#passwordless-accounts-and-device-approval), prepare a
screen-lock binding on supported signed-in native installations without interrupting first use.
Use it for local verification, including system credential requests. A missing or unsupported
hardware store leaves account sign-in available. On disconnect or observed ticket invalidation,
remove the temporary binding. Keeping device unlock after disconnecting requires explicit
enrollment. An offline installation cannot learn of remote revocation until it reconnects.

Explicit lock, device lock, idle timeout, sign-out and account switch close views, clear
in-memory secrets and stop autofill. A refreshed session cannot undo an explicit lock. A
provider request requires fresh verification even if the manager is open. Keep registration
and assertion inside the authenticated provider. Never return private passkey material through
ordinary entry reads, preview or history APIs. A registration needs local persistence before
the provider answers and publication before another device can use it.

For independent protection offer **Use my device lock** on supported installations or
**Use a separate master password**. Generate a random profile key on the client. Store a separate locally protected wrapping on each
installation. Device-only profiles have no password wrapping. Never synchronize local wrapping keys,
approval secrets or sessions in a backup. Prefer device-only Keychain and Secure Enclave, hardware-backed
Android Keystore or TPM protection. Web may use a dedicated Vault credential with WebAuthn PRF plus
an installation-local key. Keep PRF output local even during WebAuthn response serialization. Never
accept a synced login passkey as the only decryption key. On unsupported installations offer temporary
approved access or a separate master password. Do not silently fall back to unprotected disk storage.

Confirm the full saved RV1 recovery code before publishing a new independent profile. Verify local reopen and recovery before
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

Account recovery can reopen managed vaults. A managed export needs the separately configured
backup password to open offline. Its password never replaces the server's recovery method.
Save the automatically created Personal vault's destruction code from its creating installation.
It stays outside Sync and portable exports. Other vaults and the private organization log have
their own destruction codes. A recovered account cannot regenerate any of them.

In the independent domain Account recovery restores pairing only. On a replacement device pair
to the original account and server before using an RV1 code. Offline recovery requires a local
profile or portable backup. Verify the archive before saving a new device or password wrapper.
Keep the archive and code separately. Without a surviving decryption path the data is lost.

An independent device can opt in to [trusted recovery](../apps/vault/recovery.md#trusted-devices).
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
until the claim commits. A read grant covers current and future versions of one vault. Full takeover in the independent domain
can replace the synced profile protection, then authorize a separate installation through the contact's
own account. The service checks that delegation on every request. It grants no REZICS Account session
for the owner. The service must enforce withholding of sealed keys before release. An administrator
and the designated contact acting together are outside that guarantee. Revocation cannot retrieve a
released key. No tier or subscription controls these paths.

## Sync, conflict and recovery

Pair each device in its selected domain. An approved session can resume interrupted setup.
The client seals the device session to the profile and omits it from portable backups.
While running, listen for change hints, poll every minute,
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

[Automatic backups](../apps/vault/backups.md#automatic-encrypted-backups) write the same portable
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

Changing an independent master password works offline. Use the new password on this device immediately.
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
[Account pairing](../services/vault/identity.md) · [Qualification](areas/vault.md)

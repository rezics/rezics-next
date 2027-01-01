# Create, protect and pair a profile

[Vault clients](README.md)

Check who can restore the profile before saving a secret. For an existing locked profile, use
[recovery](recovery.md). For a device change, [verify the backup](backups.md) first.

## Choose protection

Hosted access requires an active Vault grant. On a new browser sign in with REZICS Account.
Complete any review requested by Account. **Personal** opens ready to save items. No separate
password, device enrollment or recovery kit is required. REZICS can restore these vaults to
the same verified account on a replacement device. The hosted service holds keys that can read
and sign for this profile. Sign out of shared computers when you leave.

- On supported phones and Macs your screen lock can unlock Vault while signed in. To keep
  that access offline after disconnecting, choose **Keep device unlock after disconnecting**
  in **Settings**. Other supported clients offer **Enable device unlock**. An offline device
  learns of a remote sign-out when it reconnects.
- Choose **Set backup password** for offline exports and local password unlock. Keep earlier
  passwords for older files. Both offline options keep account recovery enabled.
- On the installation that created Personal, choose **Save destruction code**. Store the DV1 code
  separately before clearing local storage. Account recovery and portable backups cannot replace it.
- For secrets REZICS cannot recover, choose **Open independent vaults**. Confirm your account,
  enroll a device or choose a separate master password, then save the RV1 code outside Vault.
  Enter the full code from your saved copy to finish. Create a vault and save its own destruction
  code. On a new device open independent vaults again and use the password, trusted installation
  or RV1 code. Account sign-in alone cannot unlock this profile.
- For local use choose **Use local profile**. You can work without a server or connect to your own
  [self-hosted service](../../services/vault/README.md). Local profiles use independent protection.

Each profile has its own device identity, shares and backups. Exchange profile IDs and both public
keys only with recipients using the same protection. Switching locks the current profile and
leaves unsent edits in its own storage. Return through the profile menu or **Settings**.

## Save recovery and destruction codes

For local or independent protection, create a profile. Save the **RV1-** recovery code away from this device and your backups.
Confirm the full code for account setup or the last four characters for local setup. Use **Show code again** if you need to
correct the copy. After confirmation you cannot display the code again. If account setup fails
after this check, retry or keep the local copy and reconnect from Settings. A mismatch must
be corrected before either option becomes available.
Create a vault. Check its name before storing the separate **DV1-** destruction code.
This code authorizes permanent erasure of that vault and cannot unlock it.
Lock from the header when leaving. Vault also locks after five minutes without interaction.

## Check which profile is open

After unlocking, select the profile above the sync status. Give it a nickname such as
**Personal** to tell two installations apart. You can change or remove the nickname here.
Only this installation keeps it. The full ID, paired account and sync server help you check the
destination when two profiles have the same nickname or contain vaults with the same name.

Changing REZICS accounts leaves existing data on the device. The hosted browser selects
separate storage for the newly signed-in account. If an open Vault detects a different browser
account, it locks and pauses sync. After unlocking locally, open the profile and check **Paired account**
before saving. Local edits can reach that account when sync resumes. **Offline** alone does not tell
you which account is signed in.

When sync pauses after an account change, choose **Open REZICS Account** in REZICS Browser.
The browser checks the current session when you return. On the hosted site, choose **Manage or switch
REZICS account**. **Open sync settings** lets you review the paired server and last sync without
locking Vault. Disconnecting in **Settings** locks Vault and removes the sync connection.
Your local nickname and items remain.

## Pair and resume sync

For hosted independent protection, open **Independent vaults** and check the signed-in
account before connecting. On a new device pair that same profile and unlock locally.
On other clients, enter the trusted API origin under **Settings**. Open the approval site and
enter the 12 characters shown on your device before the displayed expiry time. Check the server
and account before approving. Never approve someone else's code. To pair another empty installation,
choose **Connect to a server** on the opening screen, then unlock locally. Interrupted uploads retry automatically. Downloads resume from
the last saved page after you reopen and unlock. Choose **Resume sync** to retry a failed first sync
immediately. Changes in access can restart a download. The header shows pending changes, transfer
progress for the current vault and manual sync. The API must admit the client origin.
In **Settings** name each device, then check the name, ID and last connection before revoking access.
Encrypted names are visible to your unlocked clients and in the history device filter. A revoked device
can keep its offline copy. To reconnect it, approve a new pairing.

## Device lock

For independent protection choose **Use my device lock** to create a profile without a master password. Complete the
platform prompts to create the local key and verify it can reopen the same profile. Keep the
**RV1-** code outside Vault. You need it to restore a device-only export. Local unlock, editing,
backup and recovery work without a network or an account.

| Installation | Device lock requirements                                                                                                                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web          | A secure origin, platform user verification, [WebAuthn PRF](https://www.w3.org/TR/webauthn-3/#prf-extension) and a separate nonexportable key stored in IndexedDB. The Vault credential is separate from Account sign-in.                                                                                                            |
| Android      | Android 11 or later, a secure lock and hardware-backed Keystore with [authentication on each use](https://developer.android.com/identity/sign-in/biometric-auth#auth-per-use-keys).                                                                                                                                                  |
| iOS          | A device passcode and a device-only Keychain item gated by user presence.                                                                                                                                                                                                                                                            |
| macOS        | A signed app with access to its [data protection Keychain](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains) and system user verification.                                                                                                                                                                |
| Windows      | Windows 11, an MSVC build with the desktop [Windows Hello interface](https://learn.microsoft.com/windows/win32/api/userconsentverifierinterop/nn-userconsentverifierinterop-iuserconsentverifierinterop), configured Hello and the TPM Platform Crypto Provider. Vault checks Hello before each use. The TPM encrypts the local key. |
| Linux        | Connect one biometric FIDO2 authenticator with built-in verification, credential protection and hmac-secret. Enroll a fingerprint first. Install fido2-tools and secret-tool under /usr/bin and run Secret Service. Touch the sensor for each verification.                                                                          |

If the platform cannot protect and reopen the key, choose **Use a separate master password**.
Removing local browser data, resetting a device passcode, removing the Vault credential or losing
the Linux authenticator can prevent device unlock. A copied login passkey cannot replace this key.

When the paired browser opens under the same signed-in account it can start local verification
immediately. Explicit lock and idle timeout require a new unlock action. In the browser, both manual lock
buttons lock every open Vault tab in that browser profile, cancel pending login reviews and
discard unsaved edits. Each tab unlocks separately. Closing a tab or reaching its idle deadline
leaves other tabs alone. A browser may hide a page
without identifying whether the device locked, so Vault locks a device-protected profile on hide.
Native clients also listen for system lock events. On Linux this requires dbus-monitor and a
desktop exposing the freedesktop or GNOME screen saver signal. Lock manually before stepping away
when your host does not report screen lock.

## Switch protection methods

Use **Settings → Remove master password** and confirm the password and your saved RV1 code.
Complete both local verification steps before leaving Vault. The change keeps the profile,
recovery code, history and pending edits. A connected profile publishes it conditionally. If
another installation still needs its password, use **Review Vault protection** there to enroll a
device key before adopting the change. Older exports retain their original unlock methods.

Choose **Add a separate master password** to add password access while retaining this installation’s
device unlock. A change made concurrently elsewhere requires a new review before publication.

## Change a master password

Choose **Settings** and **Change master password**. The new password works here immediately.
Other devices switch when they sync. Keep the password used for each older backup or its recovery code.

- **Changed it elsewhere?** An offline device can still use its last password. After a cold start,
  choose **Changed your password on another device?** on the lock screen to use the new one.
  Approve this device again using your original account, then enter the synced password. Canceling
  leaves the local copy intact. If you have a pending password change here, unlock with this
  device's password or use your recovery code first.
- **Changed it on two devices?** Items can still sync. Choose **Review master password** while
  connected. Enter the synced password to use it here. To use this device's password everywhere,
  confirm the synced password or recovery code, then enter this device's password. If either
  version changes during review, choose again.

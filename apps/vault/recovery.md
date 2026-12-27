# Recover a vault

[Vault clients](README.md)

Start with the original [profile and protection method](profiles.md). Preserve any working local
copy and its unpublished changes. A new installation can import a [checked backup](backups.md)
without writing to the original file.

## Recover access

For account vaults sign in to your original REZICS Account and choose **Open account vaults**.
Recover the account first if needed. Use the backup password to restore an encrypted export offline.

**Lost all devices with independent protection?** On an empty installation, choose **Recover synced Vault**.
Enter your original Vault server URL. Follow **Continue in browser** and approve this device
with the same REZICS Account you used for sync. If you cannot sign in, recover your original
account first. Return to the approval page and check the account and server. If the approval code expired, choose **Start again** in Vault. Self-hosted deployments
use their configured sign-in provider.

Only enter the 12-character device verification code on the approval page. Email recovery cannot unlock independent profiles. Return to the Vault app, enter your saved **RV1-** recovery
code and choose a new device lock or separate master password. Vault checks the code locally and downloads the latest synced
items. If interrupted, choose **Resume sync**. Check your items and revoke lost devices in **Settings**.
Changes that never reached the server require a local copy or backup containing them.

**Still have the locked profile?** Choose **Use a recovery code** on the lock screen, enter the
**RV1-** code and set up a new device lock or separate master password. This works offline. A connected profile publishes
the change on sync. Your recovery code stays the same.

**Have an encrypted backup?** Choose **Import backup** on an empty installation and select the file.
Vault first checks the file format. If it looks incomplete, let the download finish or select another
copy. Changing files clears the unlock fields. Only the full import verifies and restores the contents.
For independent protection choose **Use a recovery code** and set up a device lock or separate password for the restored
copy. An archive made with a password can also be opened using the password from that export.
Both paths work offline. The original file is unchanged. Reconnect in **Settings** to resume sync.

Without a working device, an applicable password, an independent recovery code or an authorized
recovery contact, independent vault contents cannot be recovered.

## Trusted devices

1. On a synced installation you control, open **Settings → Trusted recovery devices → Trust this device**.
   Confirm with the device lock. For a password-only installation, confirm the master password
   and set a separate approval passphrase of at least 12 characters. The original publisher may
   enroll. Another device needs explicit permission during transfer or proof from the RV1 code.
2. On a new or locked device, choose **Ask a trusted device** and approve the original account
   in the browser. Keep the Vault screen showing the **Comparison code** open. That code belongs
   in the other Vault app, never on a website or in a message.
3. On the enrolled device open **Review recovery request**. If locked, you can use **Unlock with
   this trusted device**, approve your original account again and enter its approval passphrase.
   Check the requesting installation and expiry. Expand the device name to compare exact device IDs
   when the name is unknown or ambiguous. Type the comparison code directly from that
   screen and confirm locally. To let the recipient enroll as an approver, explicitly select that
   permission. Leave it off for a reader. Deny unfamiliar requests.
4. Within ten minutes choose device unlock or open until Vault locks. The second choice retains
   encrypted data but no reusable key. Password reset requests require a new master password. If delivery was interrupted
   during the reset, try the new password before starting again. Check the synced data and local edits.
   Remove lost devices in **Settings**. **Remove trust** turns off recovery authority for one installation.

If you chose an [emergency contact](EMERGENCY.md), they can request the access you previously confirmed.
Keep checking notices in Vault during the waiting period. No one can provision these paths after all
your keys and usable copies have been lost.

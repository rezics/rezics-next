# Encrypted backups

[Vault clients](README.md)

An export is a separate file. Sync, a scheduled backup and a server-side recovery each protect
different copies. Verify the export before you remove the local profile.

Choose a destination in the system picker or find the JSON file in browser downloads. Keep the file
outside Vault. **Remove local copy** deletes unsynced work on this installation.
See [recovery](recovery.md#recover-access) to open a backup without the original device.

## Make and check an offline backup

1. Unlock Vault and choose **Settings** → **Backups**. Check the profile. **Export backup** covers
   every local vault, attachments, history and unsent edits. Device-only setup keys, the local
   nickname, site exceptions and device pairing stay behind. Arrange another sign-in method for
   accounts with device-only codes.
2. Save the suggested JSON file outside the device. Keep older copies until the new one is checked.
   Keep the independent RV1 code separately. A backup created with a password can be opened
   with the password used when making it.
3. Choose **Check backup** and select the saved file. The open profile checks the file offline
   without importing it. Choosing another file or closing the dialog cancels verification.
   Review the vault count, any isolated edits and the available recovery method.
   If the file belongs to a different profile, open that profile.
   If verification fails, keep the original, try another copy or export again to a new file.
4. The check cannot tell you whether recent changes are missing or whether your unlock method works.
   Before removing the only working installation, try **Import backup** on a fresh one. Check the
   restored items, lock Vault and confirm that you can reopen it. Reconnect sync and schedule
   backups separately if needed.

## Automatic encrypted backups

Under **Settings** choose an hourly, six-hour, daily or weekly **Backup interval**. Daily is the default.
Select **Choose folder and enable** to save the first copy. Use a private folder outside Vault,
including a mounted NAS or a folder maintained by a sync provider. Keep the password or recovery
code separately. Each copy contains all locally available vaults and history, including unpublished
edits. As with **Export backup**, restore the JSON file with **Import backup** on an empty installation.

This schedule starts off on each installation. It runs independently of Vault sync while the
manager is open, visible and unlocked. An overdue backup runs once on return or unlock.
**Back up now** starts a new interval. **Turn off automatic backups** removes the local schedule.
If another window changes the schedule or saves a copy while you choose a folder, Vault
shows the current settings and skips the stale request. Review them before choosing again.
Canceling or failing to open the picker leaves the existing schedule in place.

After you select a different folder, Vault stops writing to the previous one. If the first
save fails, the schedule shows the last confirmed time before the change. Keep that earlier
file, check access to the selected folder and retry. A failed selection offers another folder
choice. A failed write offers a retry in the selected folder.

Earlier files remain in the folder, including after password changes or permanent erasure.
Manage retention and free space there. Periodically test an import on an empty installation.

- The desktop app stores the selected folder and schedule locally. It flushes a temporary file
  in that directory and publishes a new dated JSON file without replacing an earlier version.
- Browsers and extension pages with a directory picker, IndexedDB and Web Locks can remember a
  directory handle. Vault closes the write and reads it back before reporting success. An
  interrupted browser write can leave an empty file. Choose a completed copy for recovery.
- On Android, select a directory in the [system file picker](https://developer.android.com/training/data-storage/shared/documents-files)
  and allow access. Vault retains a grant for this folder. The provider must let Vault create,
  read back and rename a file. A private subfolder in Documents is a good starting point.
- On iOS, select a folder outside Vault in Files. Vault saves a
  [directory bookmark](https://developer.apple.com/documentation/uikit/providing-access-to-directories)
  and opens it only while saving. Choose a provider that supports writing and moving files.

Both phone apps use the same foreground schedule as desktop. For manual and automatic exports,
leave room on the computer or phone for a temporary encrypted copy in addition to the destination file.
On interruption, ignore unfinished `.part` files in the chosen folder.
If the device, browser or provider cannot retain access or publish a completed copy, choose
another destination or use **Export backup** each time.

**Review automatic backups** opens the schedule after a failure. Check the last successful save,
reconnect an unavailable drive or free space, then retry. Vault checks again after five minutes
while active. If folder access expires, use **Choose folder again**. Scheduled
work never opens a picker. A successful local save cannot confirm that a separate sync provider
uploaded the file or that a network drive will retain it.

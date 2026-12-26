---
title: "REZICS Vault"
description: "Keep passwords and verification codes offline, sync selected devices or share access with a team."
---

Vault is a standalone password manager. You can use it locally without a
[REZICS Account](../platform/accounts.md). Looking up a login uses the unlocked
profile on your device. Vault items stay outside the public Catalogue and your
Library. Signing in to the website and unlocking Vault are separate actions.

## Start on one device

1. Create a local profile. Save the **RV1-** recovery code offline and confirm it.
   Keep it separate from backups. When you create a vault, its **DV1-** destruction
   code is for permanent erasure and cannot unlock it.
2. In **Logins**, choose **New item**. Check the vault and who can read it before
   saving the login. In [REZICS Browser](browser.md), opening the manager and
   filling a login on a website are separate choices.
3. Use **Authenticator** to add a verification code. By default its setup key
   travels with the item through sync, sharing and backups. **Keep setup key only
   on this device** excludes the key from future transfers and backups. Older
   copies can remain. Keep the provider's recovery codes separately in case
   you lose this device.
4. In **Settings**, export an encrypted backup and keep it outside the app.
   Clearing local data can remove unsynced work.

## Connect another device

Sync is optional. A self-hosted server can use its own sign-in provider. REZICS-hosted
sync is a **closed beta**. Each participant needs individual access, including
anyone invited to a shared vault.

Check the server and account when pairing. Offline edits can upload later.
If two devices changed an item, compare both versions in **Conflicts** before
merging. Losing hosted access stops sync and leaves local copies and unpublished
changes on the device. Pair again if access returns.

## Share one login

In **Access and activity**, choose the recipient's profile on the same server.
Select the item or the whole vault. Review editing and access to earlier versions
separately. Compare the displayed keys with the recipient before confirming.
Revoking a share stops future delivery through that share. Other grants, existing
copies and exports can remain.

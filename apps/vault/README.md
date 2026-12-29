# REZICS Vault clients

Vault uses the same React manager in a browser, the Chromium extension and the Tauri shell.
Each installation separates the local data for each protection choice. The interface uses English
labels and the device’s date and number formats. The source is licensed under AGPL-3.0-only.

## Choose a profile

| Where to start                                  | How to regain access                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Personal** on a hosted REZICS Account         | REZICS can recover the profile to the verified account. The hosted service holds keys capable of reading and signing for it. A backup password opens encrypted exports offline. |
| **Open independent vaults** on the same account | Keep a working device, independent password or saved recovery code. Account sign-in alone cannot unlock this profile.                                                           |
| **Use local profile**                           | Work offline with independent protection. You can connect to a [self-hosted service](../../services/vault/README.md) later.                                                     |

Read [protection and setup](profiles.md) before creating a profile. Keep the **RV1-** recovery code
and each vault’s **DV1-** destruction code separate. A destruction code authorizes permanent erasure.
It cannot unlock a vault.

## Use Vault

- [Find a saved login](items.md#find-a-saved-login), [organize items](items.md#organize-a-vault) or
  [open Authenticator](items.md#open-authenticator). For filling a website sign-in see [Autofill](AUTOFILL.md).
- [Connect a device](profiles.md#pair-and-resume-sync), [share items](items.md#share-and-revoke-access)
  or [resolve conflicting edits](items.md#merge-or-restore-changes). Revocation cannot erase an offline copy.
- [Check an encrypted backup](backups.md) before replacing the only working installation.
  [Recover access](recovery.md) according to the protection method and the copies you still have.
- See [passkeys and system password providers](PROVIDERS.md) for registration and native setup,
  and [emergency access](EMERGENCY.md) for a previously authorized contact.

## Run or change a client

Start with [build and development](development.md), [browser integration](development.md#rezics-browser),
[mobile setup](development.md#run-on-a-phone) or the [hosted Web deployment](hosted-web.md).
The [component catalogue](development.md#explore-vault-in-storybook) uses fictional records.
Check actual storage, recovery and device behavior through the [acceptance journeys](../../docs/areas/vault.capabilities.md).

[Vault behavior](../../docs/capabilities/vault.md) · [Client API](../../packages/vault/src/client.ts) ·
[Sync service](../../services/vault/README.md)

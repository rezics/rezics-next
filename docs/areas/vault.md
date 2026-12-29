# Vault

## Outcome

Manage personal and team credentials locally and across devices, with encrypted portable history.
[Vault](../capabilities/vault.md) owns behavior.

## Done when

An eligible hosted user can save a first login after Account sign-in without setting up a Vault
password, passkey or recovery kit. A separate independently protected vault remains inaccessible to
account recovery. Each protection domain has its own devices, sharing, recovery and offline copies.

A login can use multiple independently shareable credentials. Personal organization also works for
read-only items. Password history follows changed secrets. Undo preserves later work and discloses
historical values only to confirmed current readers. Supported credential providers require a
matching site and local verification before using a synced passkey.

An authorized person can use [device unlock](../capabilities/vault.md#device-unlock) without a master password,
transfer access with an existing approver and recover an encrypted archive offline.

A person without an account can create, use, back up and recover a vault offline. Two authorized devices
converge after an interruption, retain both concurrent edits and reconcile them in a new commit. A team
can grant one item or the vault without disclosing prior history. Removing access stops future delivery.
Historical views show a consistent commit, including relationships and deleted items. Restoring a selection
or the whole vault leaves later history intact. Independent destruction survives retries and disaster recovery.

Daily unlock and editing on an indexed installation keep historical payloads and attachment bodies
on disk. A person can organize nested folders and find standalone and embedded codes across all
readable vaults on one offline Authenticator page. Files can resume transfer at chunk boundaries.

A user can restore a separately saved archive with the recovery code offline or pair the original
account to recover synced data. Enrolled devices can assist a locked requester. Emergency contacts
receive only the confirmed scope after the selected delay. Denial, withdrawal and service recovery
invalidate outstanding grants. Scheduled copies survive the loss of the original installation when
the user chooses independent storage.

## Scope

Standalone open-source clients and server for private use and self-hosting. Hosted Web and Sync are a
[closed beta](../../services/kernel/src/access/gates/README.md#hosted-vault) with separate Account sign-in. No change to
[public main site exposure](../products/scope.md). No device, item or history tier limits.

## Ownership

Vault owns packages/vault, services/vault and apps/vault. Auth and Access retain account authority.
UI owns common controls. Vault integration owns combined acceptance.

## Dependencies

PostgreSQL, REZICS Account for hosted sync, Rust, SQLite, WASM, React and Tauri.

## Acceptance

[Executable journeys and evidence limits](vault.capabilities.md)

Exercise local onboarding and recovery without a network. On independent devices check initial catch-up,
manual and automatic sync, interruption during acknowledgement, concurrent delete/edit, time travel and
revocation. Inspect stored and transported data for plaintext. Review extension, mobile, desktop and web
hosts, accessibility and locked states. Qualify restore and erasure separately from normal sync.

## External conditions

Production hosting, backup custody, device signing, OS integration, account deployment and recovery
rehearsal require environment-specific evidence.

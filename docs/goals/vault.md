# Vault

## Outcome

Manage personal and team credentials locally and across devices, with encrypted portable history.
[Vault](../vault.md) owns behavior.

## Done when

A person without an account can create, use, back up and recover a vault offline. Two authorized devices
converge after an interruption, retain both concurrent edits and reconcile them in a new commit. A team
can grant one item or the vault without disclosing prior history. Removing access stops future delivery.
Historical views show a consistent commit, including relationships and deleted items. Restoring a selection
or the whole vault leaves later history intact. Independent destruction survives retries and disaster recovery.

## Scope

Standalone open-source clients and server for private use and self-hosting. No change to
[public main site exposure](../scope.md). No device, item or history tier limits.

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

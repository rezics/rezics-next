# Launcher cloud sync

Players can use every local profile without an account. A player who wants the same settings on two PCs
can choose which settings to transfer through their REZICS account. Signing in, switching profiles,
reconnecting and starting a game never grant consent to upload. [GitHub Releases](github-releases.md)
distribute extension packages. Private player data stays outside the author's repository.

## Moving settings between two PCs

The [Host command](../../apps/launcher/README.md#native-preference-sync) uses the native
[account preferences API](../../services/kernel/src/access/README.md#viewer-preferences).
It needs a credential supplied by the caller on standard input. The development mock identity cannot
authorize cloud operations. The [Library device grant](../accounts.md#launcher-device-authorization)
has only shelf and progress scopes.

1. On the first PC, preview the local and cloud settings for the selected account. Check the account,
   both values and whether writing is allowed. An empty cloud object means no settings were saved.
2. Choose `push` with the preview revision and a fresh UUID. This replaces the portable settings
   in the cloud. Reading, editor, shelf and notification settings keep their current values.
3. On the second PC, preview again and choose `pull-favorites` or `pull-overlay`. Each pull changes
   only the selected local field. Preview again before applying another change. Missing cloud values
   leave existing local choices alone.
4. To remove the cloud copy, preview and choose `clear` with that revision and a new UUID. Other
   devices keep their local data. A later upload requires a fresh review.

Favorites are ordered extension IDs. A missing favorite can remain on the list until the user finds
its package. A favorite does not select a repository, install a package, start code, enable an extension
or grant access. Review provenance and permissions on each device.

## Wire contract

The authenticated owner reads `GET /v1/accounts/{accountId}/preferences` with `account:read`.
The shared client exposes `version`, `launcher` and `writable` to Launcher. A malformed or absent
Launcher section is unavailable. Only the confirmed empty object represents an empty cloud profile.
The owner can send this body with `PATCH`, `account:update` and a structured `Idempotency-Key`.

```json
{
  "expectedVersion": 12,
  "launcher": {
    "overlay": { "enabled": true, "shortcut": "ctrl-shift-f9" },
    "favoriteExtensions": ["community.loader", "studio.worlds"]
  }
}
```

The two fields inside `launcher` are optional. An Overlay preference includes both fields, with
`ctrl-shift-space`, `ctrl-shift-f9` or `ctrl-shift-f10` as its shortcut. Favorites contain at most
100 distinct `publisher.name` IDs. The [shared validator](../../services/kernel/src/access/launcher-preferences.ts)
defines their exact spelling. Sending `"launcher": null` clears the section. Omitting `launcher` keeps
its current value. Resetting a setting leaves the account's ordinary private command receipts subject
to the existing [account erasure rules](../../services/kernel/src/access/lifecycle-fence.sql).

Any changed account preference advances one shared version. A host review also covers the API origin,
account ID and both device and remote values. If the review no longer matches or PATCH returns 409,
fetch a fresh preview and let the player decide. Preserve both copies during a conflict. A lost response
can hide a successful write. Read current state before another decision. For a retry of exactly the
same API command, send the identical body and key. A replay returns the original receipt, which can
predate later changes. Reusing that key with changed input returns 422. A 401 or 403 leaves local play
available. A network failure never substitutes defaults for remote data.

## Coverage and remaining work

| Player goal                         | Available in source                                                                                                | Missing capability and next proof                                                                                                                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Use the same preferences on two PCs | Explicit host review, push, field pull and clear for Overlay and favorites.                                        | Add desktop review, real account consent and revocation for preference scopes. Verify sign-out and account switching with two independent sessions.                                                                 |
| Reconnect after offline changes     | Local play continues. Manual review compares the two copies and detects intervening writes.                        | Add an opt-in queue per account with base revisions, visible retry state and explicit resolution for simultaneous edits. Demonstrate restart while queued without cross-account delivery.                           |
| Find a game from another device     | The online Library can join local installations by Subject. Unlinked local games remain private.                   | Add reviewed associations and portable instance metadata. Demonstrate two installations of one Subject without collapsing their identities.                                                                         |
| Carry collections and reading progress | [Local groups](library.md) and [portable journals](visual-novel-journal.md) keep installations distinct. The existing [device grant](rezics-shelf.md) only reads shelves. | Define an opt-in device association for editions and portable collection rules, independent progress revisions and conflict choices. Keep notes and covers private by default. Prove that two editions of one Subject stay separate across devices. |
| Reproduce a modded installation     | Local extension management, game adapters and Minecraft pack tools. Favorites provide hints only.                  | Define portable game, loader, dependency and mod selections with exact versions and digests. Resolve licenses and review each missing artifact before downloading. Test a withdrawn source and a missing loader.    |
| Restore extension preferences       | Ordered favorites can be pulled without installing code.                                                           | Require an opt-in schema per extension, versioned data, quotas, removal and a preview. Validate that unknown fields and grants cannot enter the profile.                                                            |
| Resume a save or Minecraft world    | Local backups, export, import and restore preview.                                                                 | Build private, quota-limited save storage with checksums, generations, retention and deletion. Keep diverging saves until reviewed. Prove interruption recovery and a restore that leaves sibling worlds untouched. |
| Carry play history across devices   | [Game Footprints](../footprint.md#local-game-capture) records opted-in runs and supports manual export and import. | Integrate a separately opted-in uploader. Prove idempotent retries, private runs and account erasure.                                                                                                               |

Executable paths, device roots, JVM paths, local process IDs, tokens, credentials, author signing keys,
extension grants and enabled states stay on the device. Sync never uploads an entire profile, game
directory, plugin folder or log. A future save transfer must enumerate only the player's reviewed save
roots. Deleting a cloud copy must never delete a local game or save.

## REZICS service responsibilities

The [account preference contract](#wire-contract) already stores portable account settings. The desktop
needs an account grant for the chosen preference operations, with expiry, revocation and account switching.
Reusing a Library grant or the development mock for writes would exceed its scope. A user can give the
standalone host an authorized credential for a single operation today.

The [Subject and shelf join](rezics-shelf.md) can identify a work. It cannot determine which edition,
mod set or local save should receive an update. Keep an explicit mapping and a separate revision for
that choice. The first conflict test needs two installations under one Subject on two devices.
Only private file storage needs binary transfer. Reuse the preference API for settings within its declared
schema. The proposed mapping and save objects need owner authorization, bounded writes and erasure tests.

Plugin packages stay independently downloadable. [Community listing and withdrawal](marketplace.md#rezics-catalogue-boundary)
are separate from both the account preferences service and the private file store. GitHub does not need
any player data for these operations.

## Acceptance

- [Native account tests](../../services/kernel/test/access/preferences.test.ts) exercise two clients,
  stale and duplicate commands, account boundaries, input limits, unrelated settings and reset.
  [Erasure tests](../../services/kernel/test/access/preferences-erasure.test.ts) cover the account lifecycle.
- [Client tests](../../packages/client/tests/launcher-preferences.test.ts) verify request contents,
  refusal handling and the closed response projection. [Host tests](../../apps/launcher/src/main/automation-workbench.test.ts)
  use two disposable profiles and a loopback transport fixture.
- Release evidence still requires the packaged command against an admitted REZICS service. Test an
  offline edit, a concurrent update from a second device, revocation, recovery and clearing. Confirm
  that no executable, grant, device path or bearer appears in the other profile or command output.

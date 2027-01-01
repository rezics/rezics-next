# Review and restore an extension

A player can install a [public GitHub release](github-releases.md) or choose a local manifest or
`.rezext` file. Inspect the actual source and SHA-256 before approving the package. The publisher
prefix in an extension ID is a claim by its author. A matching digest identifies the downloaded bytes.
Neither proves that the author is trustworthy.

## What changes on approval

**New permissions** lists every addition on an update, including a wider file suffix list or a panel
that now replaces the standard controls. Check **Permissions removed** and **Permissions kept** as
well. A script can change behavior while retaining its inputs. Cancel to leave the installed copy
untouched. Approval covers the displayed set together. Disable the extension to pause all its
contributions or use safe mode to pause all downloaded extensions.

The host derives permission model v1 from the [validated manifest](extension-sdk.md). A package
cannot supply a grant list. Each scope includes its contribution kind and local ID within the extension.

| Contribution              | Scope reviewed                                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library layout or setting | Add one layout or store one boolean setting.                                                                                                                                                                   |
| Server listing            | Show the specified address in Servers. An address change requires a new review. Listing the address sends no network traffic. |
| Game                      | Match an executable filename and optional marker files. Suggest save folders for a separate review. Adding a collection is a separate permission.                                                                                                                    |
| View                      | Show text at the named location for the specified game target or applicable games.                                                                                                                             |
| Surface                   | Extend or replace a particular panel for its target. Changes to navigation, command buttons, default controls or host widgets are shown separately.                                                            |
| Command                   | Receive the supplied input and extension settings. A game command also receives the matching game's name and kind, plus Minecraft version and loader where applicable.                                         |
| Mod loader                | List and import selected suffixes in each declared folder. The strategy permits renaming or reading and editing a named state file. A script loader receives state, filenames, selections and settings. |

The host still controls file selection, previews and writes. Guest scripts have no direct file,
network, credential or process API. Trust game mods separately. The game may execute mod code.

## Updating and rolling back

For a GitHub update, Launcher checks the repository name and numeric repository ID, extension ID,
release tag and manifest version. It rejects replacement assets on an installed tag, a different tag
for the same version, and older releases. A local update can come from a different chosen path and
reuse a development version. Changing between local and GitHub sources requires removal first.

The host checks the package again when applying a review. A changed digest, origin, permissions or
installed revision requires another review. A review belongs to one profile. Removing or setting aside
an extension also expires outstanding first-install reviews on that profile. The registry writes the new copy and one previous copy
in a single atomic replacement. Identical bytes leave that restore point intact. A previous copy
means an installation that passed validation and script compilation. It may still have runtime bugs.

1. Open **Review rollback** on the installed extension. Compare the saved version, source, digest
   and permissions. A rollback can restore access that the newer package dropped.
2. Choose **Roll back** to restore the earlier package and its settings offline. The current enabled
   or disabled choice and safe mode survive. Game files, mods and saves stay untouched.
3. This consumes the restore point. Another update creates a new one. Removal discards both copies
   and their settings.

A damaged backup cannot be restored. A damaged active record is isolated for
[local recovery](extension-sdk.md#recover-an-installation). The profile stores checksums to detect
damage. Anyone able to rewrite the whole profile can also replace local checksums.
[Signed REZICS listings](marketplace.md#rezics-catalogue-boundary) retain the publisher proof with
both copies. Launcher verifies the signature locally when reading them. Check the status of either
copy on demand for withdrawal or revocation. A local file or direct GitHub release has no such proof.

## Revoked files

When Launcher checks a listing during review, installation, reporting or an explicit status check,
it verifies the signed release and matches the selected package, tag and signature. Only a
`revoked` response from the configured REZICS catalogue for that release creates a block.
Withdrawal leaves existing copies usable. An unavailable catalogue cannot tell an offline profile
about new revocations.

A block binds the extension ID, version and SHA-256. It survives restart, removal and clearing
activity. Choosing the same bytes from GitHub or disk cannot bypass it. Launcher records the
decision under `workbench/revocations/` in this profile. If storage fails, Launcher blocks the
file for this session. Fix profile storage and repeat the status check before closing REZICS Library.

- For a revoked installed file, Launcher stops its contributions and interrupts running scripts
  that rely on it. [Required dependents](extension-dependencies.md#resolve-a-blocker) pause.
  The enabled preference and settings survive. Review a different release, roll back to an
  available copy or remove the extension. A replacement skips the revoked copy and keeps any
  earlier usable restore point.
- For a revoked backup, Launcher removes the rollback action and keeps the current copy in place.
  A review made before the decision expires. The block does not undo prior changes to game files.

Automation can inspect `revocation` on an installed item and `revokedBackup` in place of
`rollback`. Each can include the catalogue's reason. Check the activation state before relying on
a contribution, even when `enabled` is true.

## Extension activity

In **Extensions**, open **Extension activity** to see the latest 100 actions in this local profile,
including those requested through the host. An open activity list updates when an entry is recorded or the history is cleared.
Each entry shows when the action finished, its outcome and the extension or contribution ID when
available. Reviews, installs, settings, activation, safe mode, repair, rollback, removal, commands
and mod operations share this history. An install includes a replacement or reload.

Search for a target ID, action or outcome. Select **Only problems** and expand an entry for a next step.
**Invalid JavaScript** and **Invalid WebAssembly** point to a provider that failed validation.
**Script error**, **Invalid JSON** and **Size limit** distinguish execution, serialization and size issues.
**Copy diagnostic** copies only the time, action, target ID when known and result code. The host checks
that the entry still exists. If copying is unavailable, the same fields appear for manual selection.

**Timed out** means the [script deadline](extension-sdk.md#script-contract) expired. If a provider
keeps timing out, disable it or restore a reviewed version. **Runtime busy** can be retried after other
actions finish. **Stopped for play** means a game launch interrupted a loader script.
For **Runtime unavailable**, check the installed host executable. **Applied, refresh needed** means
a mod change reached disk but the following read failed. Refresh the list after closing the game.

The profile stores `workbench/activity.json` locally. Entries exclude arguments, script text, results,
settings values, game names, paths, credentials and raw errors. Launcher keeps them out of extension
input, preference sync and automation responses. **Clear history** removes this file after confirmation
and preserves installed extensions and their settings. New actions resume recording. A damaged history
can be cleared separately. Storage failures can leave gaps and anyone with profile access can modify it.

## Authors and agents

Use [preview and install](commands.md) with the same source and review revision. Preview returns
`permissions.version` and the `added`, `retained` and `removed` lists. On an installed item,
`rollback` contains the prior version, source and corresponding permission changes when available.
After reviewing those changes, send the current installed revision to `edit-extension`.

```json
{ "action": "rollback", "id": "example.shelves", "revision": "<installed revision>" }
```

Starting `dev-extension` for a new local ID authorizes that initial manifest. An expanded replacement
must be reviewed and installed explicitly before watching it. Each reload compares the saved edits
with the last accepted manifest and the current installation. Removing access and adding it back
requires another review. Changes within the approved scope, including script edits, can reload without
a prompt. Use a disposable profile for development.

## Offline recovery observation

On Linux, separate [headless host](../../../apps/library/host.md) processes
opened the same new profile for every command. A local text-only extension added a note to a Minecraft
1.21.1 instance's Version page. The host reported the contribution in `extension-context` until
`disable`. Changing the file from 2.0.0 to 2.1.0 after preview invalidated approval and left 1.0.0
disabled. A new preview and install preserved that preference. Repeating the install reported identical
bytes and retained the 1.0.0 rollback. With the source file deleted, rollback restored the disabled
1.0.0 record. Only an explicit enable brought the note back. This exercised local storage and contribution
resolution. The packaged Windows app, game launch and remote releases remain separate checks.

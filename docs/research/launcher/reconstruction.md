# What a second Launcher installation can reproduce

[Current contract](../../capabilities/launcher/README.md#recovery-and-reconstruction)

A player can still play an installed game after a publisher withdraws a download. Reconstructing
that installation on another machine requires the original files and a compatible environment.
Use three separate questions during review.

1. Can this machine run the files already here with the current game, permissions and safety checks?
2. Can the recipient obtain the same inputs and reproduce the managed files?
3. Which parts remain outside Launcher control, such as the Steam build, mutable saves, OS tools or a Wine prefix?

## Evidence and product choices

| Question | Upstream example | Consequence for Launcher |
| --- | --- | --- |
| Which files have changed? | [Nexus Mods compares disk, previous and desired file identities](https://github.com/Nexus-Mods/NexusMods.App/blob/48284f38c2d91e53904b41093090fbaa8b5113ed/src/NexusMods.Abstractions.Loadouts.Synchronizers/Rules/Signature.cs#L17-L72). | During [pack updates](../../capabilities/launcher/minecraft.md), distinguish edited settings from unchanged defaults. In [interrupted imports](../../capabilities/launcher/mod-providers.md), preserve unexpected bytes even with a backup. |
| Can I send the same mod list to a friend? | [r2modman records package name, version and enabled state](https://github.com/ebkr/r2modmanPlus/blob/9776867fff5411048a17bca3e9e7e34779737e56/src/model/exports/ExportMod.ts#L1-L40). | A version can identify different archives. Compare a [Thunderstore reconstruction](../../capabilities/launcher/thunderstore.md) with the selected archive and generated file digests. Keep local paths and unselected configuration private. |
| Which game owns this folder? | [Vortex tracks Proton and compatibility data separately](https://github.com/Nexus-Mods/Vortex/blob/e70201db3bca3aea67e4b0f3f8ec692203e7268f/src/renderer/src/util/Steam.ts#L163-L176). | Protect [shared folders](../../capabilities/launcher/local-game.md#shared-installations-across-launcher-profiles) independently of the library ID. Recheck the external build during a review. A Steam update cannot be undone by restoring Launcher settings. |
| Is the previously installed extension still eligible? | [VS Code matches a malicious entry against extension identity](https://github.com/microsoft/vscode/blob/b88fd9748e3ee875e55c3096e3593922d2641db9/src/vs/platform/extensionManagement/common/extensionManagementUtil.ts#L203-L215). | Respect an observed [revocation](../../capabilities/launcher/marketplace.md) during offline use and rollback. Keep ordinary delisting separate. An offline host cannot know about new decisions. |
| Does reading the launch configuration prove isolation? | [Playnite reads launch settings including the executable and parameters](https://github.com/JosefNemec/Playnite/blob/3e8abb241873e326e27c75b59dd0d2ea367698e3/source/Playnite/EasyAntiCheat.cs#L12-L44). | A declared offline option, process observation and actual network isolation are different evidence. [Protected play](../../capabilities/launcher/protected-play.md) requires an available platform boundary for the reviewed game. |
| Would a smaller download reproduce the right game? | [DepotDownloader selects depots by platform and architecture](https://github.com/SteamRE/DepotDownloader/blob/6396afe2e34a6c40459bcb6bdafa43c83c9db8cc/DepotDownloader/ContentDownloader.cs#L524-L553). | Select the exact [published build](../../capabilities/launcher/distribution.md) before considering transfer optimizations. Neither a cache hit nor a similar version can substitute for a missing release. |

## When to revisit larger integrations

- For large multi-file releases compare whole builds, content-defined chunks and a patch with a
  full-download fallback on representative updates. Measure transferred bytes, request count, CPU,
  free space, repair cost and storage isolation per publisher. Require the same verified final tree.
- Before adding unattended updates, evaluate [TUF](https://theupdateframework.github.io/specification/latest/)
  for trusted metadata, expiry, rollback protection and key rotation. Exercise offline recovery,
  revoked keys and interrupted replacement before any rollout. Routine metadata expiry concerns new
  downloads. A known malicious release has a separate execution decision.
- A new store, companion program or game-specific online mode needs explicit evidence for its exact
  build, changed files, process handoff and allowed connections. Failure to prove the required scope
  must leave that mode unavailable. Ordinary play cannot certify anti-cheat compatibility.
- For a new source, record which metadata can be shown, which files the player must collect and which
  may be redistributed. Prefer the publisher's documented interface. [Manual collection](../../capabilities/launcher/manual-mods.md)
  keeps credentials with the publisher and records only locally verified bytes. A digest by itself
  cannot establish authorship or the right to redistribute.

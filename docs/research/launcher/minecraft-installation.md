# Minecraft Java after installation

[Current contract](../../capabilities/launcher/README.md#minecraft-maturity)

**Can a player keep two copies of the same release, choose a different identity for each and change one
copy's content without disturbing the other?** This is the test that ties accounts, Mods and mod-owned
resources together. [Creation](minecraft-creation.md) and the [maturity study](minecraft-repair.md)
cover version selection, pack installation, Java and world recovery. The [Minecraft owner](../../capabilities/launcher/minecraft.md)
and [distribution owner](../../capabilities/launcher/distribution.md) define supported behavior.

## What other launchers actually do

Read-only inspection on 2026-12-12. Each source link pins the repository and revision. No upstream
application was built or run. These examples establish the cited paths only.

- **PCL-CE** saves a named [offline profile](https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/PCL.Launcher/Views/Pages/Launch/PageLoginOffline.axaml.cs#L79-L133) with a separate profile ID.
  Its [instance resource view](https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/PCL.Launcher/Views/Pages/Instance/PageInstanceCompResource.axaml.cs#L41-L143) distinguishes disabled, updatable,
  erroneous and duplicate entries alongside text search. Keep problem filters discoverable even when
  every row looks installed. [Custom launcher licence](https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/README.md#L86-L89).
- **HMCL** gives an [offline identity](https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCLCore/src/main/java/org/jackhuang/hmcl/auth/offline/OfflineAccount.java#L37-L73) a name and UUID.
  [Mods](https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/instances/ModListPage.java#L113-L138) reload when the instance changes.
  [Resource packs](https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/instances/ResourcePackListPage.java#L140-L155) have selection-wide enable, disable, remove and
  update checks. A local name field alone says nothing about launch eligibility.
  [GPL-3.0-or-later with HMCL terms](https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/instances/ResourcePackListPage.java#L1-L2).
- **Prism** explicitly requires an owning Microsoft account before [adding an offline account](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/ui/pages/global/AccountListPage.cpp#L141-L161).
  Its [instance shader page](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/ui/pages/instance/ShaderPackPage.cpp#L51-L83) offers downloads, updates, version selection
  and update locks. Track account creation, authorization to play and resource maintenance independently.
  [GPL-3.0-only](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/COPYING.md#L4-L16).
- **Modrinth App** passes the [instance ID](https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/apps/app-frontend/src/components/ui/AddContentButton.vue#L12-L34) to local addition and search.
  Vanilla opens resource packs. [Managed-content warnings](https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/apps/app-frontend/src/composables/instances/use-managed-content-policy.ts#L81-L115) explain which
  edits a later sync can undo. Keep the target and file owner visible through confirmation.
  [App frontend GPLv3](https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/apps/app-frontend/LICENSE#L1-L4).
- **XMCL** reads the game's [resource pack order](https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-keystone-ui/src/composables/instanceResourcePack.ts#L146-L181) and distinguishes
  [Iris, Oculus and OptiFine settings](https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-keystone-ui/src/composables/instanceShaderPack.ts#L124-L184). A file present in the directory
  can still be absent from the active selection. [MIT](https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/LICENSE#L1-L9).

**Yes Steve Model (YSM)** adds a layer below the installed mod. Its [format guide](https://yesstevemodel.github.io/en/wiki/type/)
describes folders, archives and encrypted `.ysm` files. Keep player imports inside the instance's
`config/yes_steve_model/custom`. The sibling directories hold authorization-controlled models, regenerated
built-ins, server cache and exports. The [official FAQ](https://yesstevemodel.github.io/en/wiki/faq/)
lists Fabric 1.21.1 with YSM 2.6.5 as one reproducible target and describes model reload and selection.
An older mod can reject a newer model. File checks cannot certify display in game.

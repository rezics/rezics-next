# Creating a Minecraft Java instance in a game library

A player adding a game from a collection can start with a clean instance or a pack with its own requirements.
What can the Launcher decide on the player's behalf, and which decisions need an explicit choice?

The [Minecraft contract](../launcher/minecraft.md) owns the supported configurations and verification rules.
This note complements the [maturity study](minecraft-launcher-maturity-codex.md) with a source review of the
player's first choices on 2026-12-12. The two repositories were shallow-cloned without a working tree.
Inspection used Git tree and blob reads. No upstream programs were run, and no code, artwork or UI text
was imported. The observations concern source behavior, without a live comparison of the two applications.

## PCL Community Edition

The PCL2-CE repository resolves to PCL-CE. At revision
[2813934b2d2b29afee0616006e9475b142d72598][pcl-revision], the [licence map][pcl-map] assigns the
[custom PCL distribution licence][pcl-specific] to both `PCL.Launcher` and `PCL.Launcher.Core`, including
the UI and pack files below. Other directories use [Apache 2.0][pcl-root]. The earlier study's repository-level
licence label does not describe these two directories at this revision.

- [Installation page][pcl-form] selects the game first, derives a name from the game and components,
  considers collisions in the destination directory and stops regenerating the name after an edit.
  [Loader selector][pcl-loader] clears previous component selections on a game change, then starts fresh
  list requests. This avoids applying a loader build chosen for a different release.
- [Modrinth import][pcl-pack] reads game and loader requirements from archive dependencies. The parser
  distinguishes Forge, NeoForge and Fabric and rejects Quilt. A player with a pack should reach its
  requirements directly, without first choosing a potentially conflicting version in the blank-instance form.

## HMCL

Revision [ae3098e905c9f2969e9154a0466a5837c46dd33a][hm-revision] lists [GPLv3][hm-license] with
[additional section 7 terms][hm-terms] concerning release identification and copyright notices.

- [Versions page][hm-search] filters a downloaded list by category and name. The game picker starts on
  releases. [Its loading code][hm-load] distinguishes a failed provider request from a successful result.
  [Installer navigation][hm-filter] passes the chosen game into component selection and excludes
  incompatible states.
- [Instance naming][hm-name] can recover a generated name after a manual edit. [Java constraints][hm-java]
  give the game manifest a role in runtime selection and account for modded configurations.
- [Modpack navigation][hm-import] skips source selection if the wizard already has a source. The
  [installation task][hm-task] distinguishes local files and remote manifests, and updates and new installs.

## Decisions for REZICS

**Start from the collection.** The [plugin](../../apps/launcher/src/plugins/minecraft/index.tsx) offers a creator
and a direct Modrinth import. The host handles collection membership after completion. Cancelling import
from creation restores the draft. The name follows the exact release and loader until edited, with an explicit
reset. The host allocates the instance ID and folder. The renderer has no reason to scan directories or
invent numeric suffixes for display names. Linking a Subject is optional.

**Pin a release.** The [version picker](../../apps/launcher/src/plugins/minecraft/versions.tsx) serves
creation and Settings. Its filter narrows existing choices locally. Latest release and latest stable are
shortcuts to specific IDs. A new game or loader selection invalidates the old build, and pre-release builds
remain explicit choices. A failed request offers retry. An empty loader list points to another release or
loader. Only stable game releases exposed by [the host catalogue](../../packages/launcher-core/src/minecraft-versions.ts)
are available. A snapshot category or free-form version would promise unsupported inputs.

**Separate creation from preparation.** Offline mode can save Minecraft 1.21.1 with Vanilla or Fabric
0.16.14 without a provider request. Other choices need the catalogue. A player who loses connectivity
can keep a draft or explicitly return to a built-in choice. Saving does not start a game download or sign-in.
Managed Java follows the release during preparation. For a local runtime, the
[desktop picker](../../apps/launcher/src/main/plugins/minecraft.ts) requires a saved instance ID and the
host checks the selected executable against the release. Cancellation and failed checks leave one instance
with a choice to retry or keep managed Java. The renderer does not infer Java majors from version strings.

**Review the pack before installing.** The [pack view](../../apps/launcher/src/plugins/minecraft/packs.tsx)
offers a local `.mrpack` and an explicit online search. Both show the pinned game and loader, required files,
skipped entries and overrides. The byte count covers required files. The transfer size depends on the cache.
A local archive can still need downloads. Existing in-place checks, world-copy warnings, preview tokens,
Java validation and installation cancellation stay with the pack flow. There is no generic ZIP installer.

## Evidence boundary

The [creation tests](../../apps/launcher/src/plugins/minecraft/creation.test.tsx) exercise rendered controls
against fixture desktop calls. They cannot qualify a packaged executable, a real provider download,
Java execution, Microsoft ownership or world entry. Those remain in the
[Minecraft verification record](../launcher/minecraft-evidence.md).

[pcl-revision]: https://github.com/PCL-Community/PCL-CE/commit/2813934b2d2b29afee0616006e9475b142d72598
[pcl-map]: https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/README.md#L86-L89
[pcl-specific]: https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/PCL.Launcher.Core/LICENCE
[pcl-root]: https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/LICENSE
[pcl-form]: https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/PCL.Launcher/Views/Pages/Download/PageDownloadInstall.axaml.cs#L276-L364
[pcl-loader]: https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/PCL.Launcher/Views/Pages/Download/InstallLoaderSelector.cs#L256-L281
[pcl-pack]: https://github.com/PCL-Community/PCL-CE/blob/2813934b2d2b29afee0616006e9475b142d72598/PCL.Launcher.Core/Modpack/Modrinth.cs#L111-L165
[hm-revision]: https://github.com/HMCL-dev/HMCL/commit/ae3098e905c9f2969e9154a0466a5837c46dd33a
[hm-license]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/LICENSE
[hm-terms]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/docs/README.md#L67-L77
[hm-search]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/download/VersionsPage.java#L320-L489
[hm-load]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/download/VersionsPage.java#L92-L109
[hm-filter]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/download/AbstractInstallersPage.java#L63-L78
[hm-name]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/download/InstallersPage.java#L101-L138
[hm-java]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCLCore/src/main/java/org/jackhuang/hmcl/game/JavaVersionConstraint.java#L18-L91
[hm-import]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/download/ModpackInstallWizardProvider.java#L135-L159
[hm-task]: https://github.com/HMCL-dev/HMCL/blob/ae3098e905c9f2969e9154a0466a5837c46dd33a/HMCL/src/main/java/org/jackhuang/hmcl/ui/download/ModpackInstallWizardProvider.java#L69-L108

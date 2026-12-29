# Creating and repairing a Minecraft installation

[Current contract](../../capabilities/launcher/README.md#minecraft-maturity)

Compare the decisions exposed by different launchers. The [Minecraft guide](../../capabilities/launcher/minecraft.md) identifies supported REZICS journeys.

## Source findings

The references are local shallow clones under `.reference/launcher/`. Source was inspected at the listed revisions
without building or running the reference projects. Licence entries describe source packages checked at that revision.

| Clone | Licence | What informed the design |
| --- | --- | --- |
| `prism` | GPL-3.0-only | Chooses an account for the instance and checks ownership in the launch controller. Resolves components as a distinct task, executes a Java probe and determines which verified files a pack update should change. [Launch controller][prism-launch] · [Component updates][prism-components] · [Java checker][prism-java] · [Modrinth instance task][prism-pack] |
| `xmcl` | MIT | Separates Java discovery and per-instance selection from downloads. The installer enforces loader-specific constraints. The launch service redacts access tokens and exposes lifecycle, crash context and process termination. [Install coordinator][xmcl-install] · [Launch service][xmcl-launch] |
| `xmcl-core` | MIT | Provides manifest resolution, game asset and library downloads, completion or diagnosis of interrupted installs, per-file Java verification and the process launch API. Check the installed package exports when adopting APIs from the newer source. [Complete installation][core-install] · [Java runtime][core-java] |
| `modrinth` | Modrinth App GPL-3.0-only | Separates pack installation from running profiles. Stages the import, hashes files and tracks downloads. The process owner collects output and the log API applies redaction. [Pack install][modrinth-pack] · [Process state][modrinth-process] · [Log API][modrinth-logs] |
| `packwiz` | MIT | Exports a format version, exact game and loader dependencies, checked file records and client/server overrides. A pack thus carries a reproducible selection of inputs. [Pack export][packwiz-export] |
| `pcl2-ce` | Apache-2.0 | The Chinese-facing launcher separates Java discovery, release and loader selection, checksummed downloads, and pack overrides. Import preserves a checklist that can surface progress and failure. [Java service][pcl-java] · [Download core][pcl-download] · [Pack import][pcl-pack] |

Prism, XMCL and PCL Community Edition agree on versioned independent instances, compatible Java selection and
operator-visible repair. Prism, Modrinth App and PCL Community Edition make importing a real pack a different
journey from finding individual mods. Their provider coverage, scopes and install mechanics differ. Adopt one
reproducible pack format and support the ordinary Java player journey before copying additional format breadth.

Mojang's 1.6.4 profile passes the named virtual directory to the game. XMCL creates hard links there and keeps
existing destinations. Prism reads the asset index's `virtual` flag and copies downloaded objects under their
original names. REZICS checks the contents of these named files during preparation and Play, replacing stale
copies and hard links so changes to the virtual directory do not affect the download cache.
[Mojang 1.6.4 asset index](https://launchermeta.mojang.com/v1/packages/770572e819335b6c0a053f8378ad88eda189fc14/legacy.json) ·
[XMCL virtual assets](https://github.com/Voxelum/minecraft-launcher-core-node/blob/154e2719b1ac962631d80ae4a280382f4f1ac09d/packages/core/launch.ts#L249) ·
[Prism virtual assets](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/minecraft/AssetsUtils.cpp#L196)

The Linux Java 25 manifest marks `lib/jspawnhelper` and the Java command-line tools executable and lists
links to the shared license files. The installed XMCL runtime task checks file contents but leaves executable
permissions to its caller. Its link attempt suppresses failures. Prism reports failures while laying out links
for a downloaded Java bundle. REZICS uses XMCL's verified downloads and applies the published runtime layout
before Java runs. Mojang's current Windows x64 manifests for Java 8, 17, 21 and 25 list regular files and
directories.
[Mojang Linux Java 25 manifest](https://piston-meta.mojang.com/v1/packages/0c16f58e591e144625a6d30a64e9314897f73a29/manifest.json) ·
[Mojang Windows x64 Java 25 manifest](https://piston-meta.mojang.com/v1/packages/b374544c680d965fb5535977d7cb04c6befe1930/manifest.json) ·
[XMCL runtime installer](https://github.com/Voxelum/minecraft-launcher-core-node/blob/154e2719b1ac962631d80ae4a280382f4f1ac09d/packages/installer/java-runtime.ts#L222) ·
[Prism Java link task](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/java/download/SymlinkTask.cpp#L44)

XMCL adds `repo1.maven.org` after the library profile URL. Maven's source defaults to `repo.maven.apache.org`,
and Sonatype supports both hosts over HTTPS. Both served the JSpecify bytes matching Mojang's 26.3 checksum.
The pinned XMCL 2.0.3 transfer library opens one output file for all candidate URLs. A loopback reproduction
left bytes from a longer failed response after overwriting it with a shorter, correct response. REZICS starts
a separate XMCL transfer for each source and publishes only the staged file that matches the profile checksum.
[XMCL library URL order](https://github.com/Voxelum/minecraft-launcher-core-node/blob/154e2719b1ac962631d80ae4a280382f4f1ac09d/packages/installer/libraries.ts#L139) ·
[Apache Maven central default](https://github.com/apache/maven/blob/5223074e77771a93a3670af95f2155fbde6f38f3/api/maven-api-core/src/main/java/org/apache/maven/api/Constants.java#L123) ·
[Sonatype TLS endpoints](https://central.sonatype.org/faq/ssl/)

Prism checks the instance's resolved Java path, detects whether the path came from an instance override, and
reports which setting the player can correct. The Launcher version-change checks use two Java majors to exercise
the original instance and its destination independently.
[Prism Java check](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/launch/steps/CheckJava.cpp#L44)

Prism has an explicit Java test in Settings. XMCL resolves the selected instance runtime and reports Java
selection failures with typed causes. Launcher exposes a separate Java check through Settings and the Host.
It uses the exact release requirement and reuses the runtime verification used by Play.
[Prism Settings Java test](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/ui/widgets/JavaSettingsWidget.cpp#L373-L390) ·
[XMCL Java launch checks](https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-runtime/launch/pluginLaunchPrecheck.ts#L129-L148)

[core-install]: https://github.com/Voxelum/minecraft-launcher-core-node/blob/154e2719b1ac962631d80ae4a280382f4f1ac09d/packages/installer/installer.ts#L59
[core-java]: https://github.com/Voxelum/minecraft-launcher-core-node/blob/154e2719b1ac962631d80ae4a280382f4f1ac09d/packages/installer/java-runtime.ts#L110
[modrinth-logs]: https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/packages/app-lib/src/api/logs.rs#L19
[modrinth-pack]: https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/packages/app-lib/src/api/pack/install_mrpack.rs#L146
[modrinth-process]: https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/packages/app-lib/src/state/process.rs#L266
[packwiz-export]: https://github.com/packwiz/packwiz/blob/170b22d785959dda5876b54b7f16e1b807a57fb6/modrinth/export.go#L189
[pcl-download]: https://github.com/PCL-Community/PCL2-CE/blob/5a99917e06c6e25b8d910dd52887634e31696787/PCL.Launcher.Core/Download/Core.cs#L78
[pcl-java]: https://github.com/PCL-Community/PCL2-CE/blob/5a99917e06c6e25b8d910dd52887634e31696787/PCL.Core/Minecraft/Java/JavaService.cs#L25
[pcl-pack]: https://github.com/PCL-Community/PCL2-CE/blob/5a99917e06c6e25b8d910dd52887634e31696787/PCL.Launcher.Core/Modpack/Modrinth.cs#L13
[prism-components]: https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/minecraft/ComponentUpdateTask.cpp#L24
[prism-java]: https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/java/JavaChecker.cpp#L125
[prism-launch]: https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/LaunchController.cpp#L82
[prism-pack]: https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/modplatform/modrinth/ModrinthInstanceCreationTask.cpp#L93
[xmcl-install]: https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-runtime/install/InstallCoordinator.ts#L142
[xmcl-launch]: https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-runtime/launch/LaunchService.ts#L478

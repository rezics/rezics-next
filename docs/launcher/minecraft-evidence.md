# Minecraft qualification evidence

## Windows provider and content checks

On 2026-12-12 the [public metadata check](native-checks.md#optional-public-provider-checks) used
the host's own readers for Mojang, Fabric, Forge, NeoForge and Modrinth. It resolved Java 21 for
1.21.1 and Java 25 for 26.4. The 1.21.1 Forge recommendation differed from the newest stable
release. NeoForge for 26.4 offered a beta without a stable default. Searches and exact version
selection succeeded for mods, packs, resource packs and shaders. This run downloaded only metadata.

The [offline desktop check](native-checks.md) used two disposable instances with distinct players.
It exercised the per-instance selector, local JAR review, isolated mod details, reviewed resource
and shader ZIPs, and a YSM resource toggle. It verified the selected files after a reload. The
fixtures contain no playable client or model. Licensed gameplay, renderers and real model loading
are separate checks.

The Windows host test uses a local process fixture for Java and synthetic authorization responses.
It verifies that a player without an owner cannot launch, a linked offline identity can start and
stop a prepared installation, and public results and logs exclude the synthetic credentials.
The packaged desktop recovered a synthetic encrypted value after restarting the process with the
same disposable Windows profile. Neither operation used a real Microsoft credential.

## Preparation and repair

The packaged Linux Launcher restored five interrupted preparations to its activity sidebar after the
process stopped during an official Vanilla 26.3 asset check. Opening the interrupted install from Extensions
focused its retry controls, and the retry completed. Separate interruptions after the atomic instance write
left the saved install and repair ready on restart. The repair restored the official client digest after
a same-size corruption. The interrupted and ready views were checked in compact dark and desktop-width light layouts.

Linux Electron qualification installed official Minecraft 1.21.1 Vanilla resources and applied Fabric
0.16.14 to the same instance. The activity entry opened the version settings and focused its heading.
The existing world bytes matched and the backup was labelled with the previous Vanilla selection.
In a separate packaged run, a same-size change to the official Vanilla client produced an
installation failure. The player opened repair from the launch log and restored the original Mojang digest
with the world intact. The next attempt reached the account screen.

A clean packaged Linux run downloaded Minecraft Java 26.3 Vanilla, the stable release listed by Mojang on
2026-11-21. A fresh profile using the candidate archive selected the labelled latest release and pinned 26.3.
Using the populated resource cache, the candidate verified the metadata, client, asset index and 5,149 unique
assets against their published hashes. Mojang's managed Java reported version 25.0.5.1. Removing its executable
sent Play to installation repair. Repair restored the Java executable byte for byte, reused the verified
client and a checked asset, and kept the existing world fixture. The next Play attempt reached the Minecraft
accounts section. [Minecraft Java Edition 26.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-3)

With the other official Vanilla 26.3 files cached, the Linux package installed a new instance without
JSpecify cached. The previous package failed while both Mojang's library endpoint and `repo1.maven.org`
were blocked by the fixture. The update downloaded the JAR from `repo.maven.apache.org` and matched
Mojang's published SHA-1. After a same-size change to the JAR, Play opened installation repair. With
Mojang and `repo.maven.apache.org` blocked, repair retrieved the same bytes from `repo1.maven.org`, kept
the world marker and allowed Play to reach account selection again. The same package prepared Forge 66.1.9
and NeoForge 26.3.0.115 for Minecraft 26.3, repaired their generated library records and reached account
selection with the worlds preserved.

The same official Vanilla 26.3 cache qualified same-size corruption in an indexed asset and in the managed
Java runtime's `lib/jrt-fs.jar`. Java still reported its version with the damaged JAR. Play opened installation
repair for both failures before account selection. Repair restored the published digests, kept the existing
world and reused the sampled valid client, asset and Java executable. With a healthy cache, the new checks
reached the account prompt in around 1.3 seconds on the Linux test host, compared with 0.4 seconds before them.

The Windows x64 Host installed by the NSIS candidate from `1707758584c` selected Vanilla 26.3 from
Mojang's live catalogue on 2026-11-22. From an empty profile under Wine, it downloaded the client and
managed Java 25 x64. Cancelling at 32 of 5,149 asset objects left the instance unprepared. After the
Host restarted, retry completed the same instance and reused the verified client JAR. During separate
launch attempts, a same-size change to an indexed asset and one to Java's `lib/jrt-fs.jar` each directed
the caller to installation repair. Repair restored the published digests. A selected-world backup
then restored the changed region file and checkpoint without changing the sibling world. Two cold
Host sessions reached account selection. Native Windows licensed sign-in and world entry remain
unverified for this candidate.
[Minecraft Java Edition 26.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-3)

The previous Linux package prepared Mojang's Java 25 for Vanilla 26.3, but `ProcessBuilder` returned a
permission error because `lib/jspawnhelper` lacked executable permission. Opening the same installed instance
with the updated package and pressing Play restored 32 executable files and 205 published links from the
verified cache. The JVM created a child process and read its exit status. After damage to a runtime JAR and a
link, Verify and repair restored both and kept the existing world. Play then reached account selection.
The Windows x64 package's Node runtime under Wine verified all 411 regular files in the official Windows Java
25 manifest and ran the same Java child-process fixture.

The Host CLI rejected Java 17 for a new Minecraft 1.21.1 instance and kept its saved policy when release
metadata was unavailable. After installation, it checked the selected Java against the stored requirement
with release metadata unavailable. Linux Settings checked an official managed Java 25 runtime in a prepared
fixture profile, reported same-size runtime corruption, and rejected a Java 8 selection without changing the
policy. The Windows console host from `1e7d954928` checked the official Windows x64 Java 25 cache under Wine,
reported the same corruption as a repair issue, and resolved a compatible `javaw.exe` selection to
`java.exe`. The new Java check has not been exercised on native Windows.

The standalone Windows x64 Host from `fb0ace48ab4` prepared official Minecraft 1.21.1 under Wine from
an empty profile. The Host was killed after it recorded progress on 32 of 3,890 asset objects. The next
Host reported the interrupted attempt and found no committed installation. Repair completed the same
instance and reused the client JAR, which matched Mojang's published SHA-1. Launch diagnosed a
same-size change to the client JAR. After another same-size change to the managed Java executable,
repair restored both files to their original digests. Fabric Loader 0.16.14 prepared in a separate
instance and reused the verified client and Java files. The Host probed Java 21 x64 successfully and both
instances reached account selection through the console. Licensed sign-in, world entry and native Windows
remain unverified for this run.

The packaged Linux Launcher prepared official Vanilla 1.6.4 with Mojang's Java 8 and checked all 1,120
named assets. The previous package reported a successful repair with a damaged named icon still in place.
The updated package replaced a legacy hard link, then restored a changed icon and a missing icon from the
verified cache before reaching account selection. The world marker and an unrelated local file were preserved.
Vanilla 26.3 also reached account selection after verification. The Windows x64 package's Node runtime
under Wine exercised the same hard link replacement and changed or missing file recovery with a fixture.

On Linux, an ordinary file occupied the old native extraction path. The baseline packaged Launcher
remained in launch preparation and never started Java. The updated package started a Java fixture twice
with only a loopback network, using recorded account responses and all eleven Linux x64 native archives
from Mojang's Minecraft 26.3 profile. It extracted twelve files per launch. Java loaded LWJGL, wrote a
world marker and exited successfully each time. Each launch used a different native directory and
removed it after exit. Archive checksums, old path contents and the previous save marker were preserved.

On the packaged Linux Launcher, Vanilla 26.3 and Fabric 0.20.1 shared a verified copy of the game descriptor.
Changing the installer's cached descriptor left both prepared instances able to reach account selection.
A same-size change to the pinned Fabric descriptor routed Fabric to repair while Vanilla could still proceed.
A same-size change to the shared descriptor routed Vanilla to repair as well. Repair restored both pinned
copies and the Mojang descriptor, kept the existing client digest and world bytes, and returned both
instances to account selection. Separate packaged runs restored the pinned Forge 66.1.9 and NeoForge 26.3.0.115
descriptors after the same change and reached account selection on Minecraft 26.3.

On packaged Fabric 0.20.1 for Minecraft 26.3, same-size changes left the ASM and Fabric Loader JARs
readable as ZIP files. Play identified each damaged library before account selection. Repair restored ASM
to the checksum in the Fabric profile and the Loader JAR to the checksum from Fabric's Maven repository.
The client digest and world bytes matched their earlier values, and Play reached account selection.
The real Fabric 0.16.14 profile for Minecraft 1.21.1 also produced all eight checksums, including
Intermediary from Maven.

The packaged Linux Electron route also prepared upgraded copies with official Minecraft 1.21.1 and Fabric
0.16.14. After a blocked assets directory caused preparation to fail, reopening the window and retrying retained
the selected world. The ready copy matched the XMCL sample's level and region bytes and omitted the session
lock. A second copy used the same verified resources and contained no worlds. Both originals kept their bytes.
The compact dark and desktop-width light layouts exercised the two world selection modes.

In the packaged Linux Launcher, switching from 26.3 to 1.21.1 refused an in-place change on an instance with
two XMCL sample worlds. The default downgrade copy prepared official Vanilla 1.21.1 with Java 21 and
contained no worlds. After explicit confirmation, a second independent copy contained only the selected
world, with matching level and region hashes and without the session lock. Both source worlds kept their
hashes. A worldless instance could apply the same downgrade in place. Previewing a Mercury Forge pack for
the older 1.20.1 release showed the same world warning and initially left both worlds unchecked.

From an empty Linux profile, the terminal host previewed a change from Vanilla 1.21.1 to a separate
Vanilla 1.20.1 instance. It downloaded and verified the official client, assets, libraries and managed
Java 17. The attempt reached Ready, published the selected world in the new instance, and preserved the
source world byte for byte. This run covered preparation and copying through the CLI. Microsoft account
authorization and entering a world on physical Windows remain part of the packaged qualification.
The packaged Windows console host opened the profile under Wine, reported the in-place blocker, listed the
selected world's recorded release and rejected changed choices and missing confirmation before starting work.

A separate packaged Linux run used two XMCL sample worlds in a Vanilla 1.20.1 instance, with one
sample's `level.dat` release label set to 26.3. Launcher blocked an in-place change to 1.21.1.
Escape returned focus to the copy action and cancelling left only the original instance in the library.
After confirmation, Launcher prepared official Vanilla 1.21.1 and published a copy containing only the
selected world, with matching level and region hashes.
Using the same fixture in a separate run, Launcher imported the Mercury Forge pack for 1.20.1 after showing
the world warning. Only the chosen world appeared in the Forge instance. Both original world hashes and the
source instance record matched their previous values. Core tests also changed the recorded release during
preparation and verified that an earlier approval could no longer publish either kind of copy.

The packaged Electron archive installed official Minecraft 1.21.1 and Fabric 0.16.14 on Linux, then installed
Fabric API 0.116.1+1.21.1 from Modrinth. After a same-size change to its managed JAR, Play linked to Mods and
the repair restored the original published SHA-512. The installed record, world and independent file matched
their previous bytes or values. The next launch attempt reached account selection.
[Fabric API release metadata](https://api.modrinth.com/v2/version/vtBTVr1F)

The packaged Mods browser previewed Continuity 3.0.0+1.21 and its Fabric API dependency on Minecraft 1.21.1.
Cancelling left the instance untouched and returned focus to the release. Installing Fabric API during an open
review made that review stale. Refreshing showed only the remaining Continuity install, and both installed
JARs matched their published digests. Selecting the older Continuity release showed the installed and replacement
versions before any change. The interface passed in the compact dark and desktop-width light layouts.
[Continuity release](https://modrinth.com/mod/continuity/version/kSPJ4hQv)

The serving Host CLI installed Continuity 3.0.0+1.21 and Fabric API 0.116.18+1.21.1 from Modrinth.
Their files matched the published SHA-512 digests. A reviewed disable changed both entries. Repair
replaced a same-size damaged Fabric API JAR and kept it disabled. A fixture refused a changed
provider digest before artifact download, and an open Linux desktop reflected CLI import, disable,
repair and removal of a local managed mod. [Continuity release](https://modrinth.com/mod/continuity/version/kSPJ4hQv) ·
[Fabric API release](https://api.modrinth.com/v2/version/5SwzqWUu)

The standalone Linux Host and Windows x64 Host under Wine refused to review or confirm Continuity
3.0.0+1.21 when its retained Fabric API 0.116.1+1.21.1 JAR had same-size damage. After exact repair,
the review installed only Continuity and both JARs matched the published digests. The unrelated local
JAR kept its existing bytes. A fixture damaged a retained transitive requirement during download and
the install left the staged change unpublished. Linux Electron showed the dependency error, repaired
Fabric API from Installed mods and retried the review with only Continuity. Native Windows desktop
review and licensed world entry for this pair remain unverified.
[Continuity release](https://modrinth.com/mod/continuity/version/kSPJ4hQv) ·
[Fabric API release](https://api.modrinth.com/v2/version/vtBTVr1F)

Packaged Linux Electron reviewed a three-mod dependency chain at compact dark and desktop light widths.
Cancelling preserved the files and returned focus to the mod. A separate toggle made an open review stale.
Refreshing the review allowed the group to be disabled, and after a window reload the final mod could be
enabled together with its requirements. JARs, an unmanaged file and a fixture world kept their bytes. Core
checks also refused an occupied destination and a damaged dependency before changing the group. The installed
Windows host exercised the same grouped changes under Wine. Native Windows Mods UI remains unverified.

The Linux Electron fixture followed a duplicate-mod process report from Logs to Mods. It showed the exact
managed and manual JAR names, identified a committed Modrinth pack file, and skipped metadata reads for a
linked archive. The open-folder action sent the instance path to the shell port. Rescanning after a manual file
rename cleared the repeated ID and showed the disabled file. Native Windows file-manager and loader checks
for this panel remain pending.
The Linux desktop disabled the conflicting manual JAR directly from the diagnostic and preserved an
occupied destination, the managed JAR and both pack file names. A CLI re-enable refreshed the open
panel. Core checks refused a stale scan and finished an interrupted change when both names linked
to the same file. Dark and light desktop layouts exercised both states.

The packaged application searched Modrinth, discarded a verified download after preview,
and installed the Forge and Fabric editions of Mercury Beta 1.0.0 in separate instances. Only the selected
fixture world appeared in the Fabric instance. Editing the copy left both Forge worlds and the original
pack intact. During an in-place update to the real Mercury Forge release, cancelling with mods in staging
kept the previous pack ledger, world and independent mod intact. Retrying the same verified preview applied
the update. The packaged Logs panel recorded a fixture process exit, filtered synthetic credentials and local
paths from the clipboard report, and focused the installation controls after a recognized pre-launch failure.
Windows world entry is a separate qualification step.
[Mercury Forge release](https://modrinth.com/modpack/mercury-performance/version/M4Ij32cv) ·
[Mercury Fabric release](https://modrinth.com/modpack/mercury-performance/version/hfSow7J1)

The serving Host CLI previewed, installed and exported the online Mercury Fabric 1.0.0 release. The
30 installed files matched their published SHA-512 digests, and repair restored a same-size damaged
download. A fixture interrupted a staged update from the CLI and retried the same preview. The update
preserved worlds, an independent mod and edited settings. The open Linux Packs panel reflected both
CLI installs and the separate instance with one selected world.
[Mercury Fabric release](https://modrinth.com/modpack/mercury-performance/version/hfSow7J1)

The packaged Linux Launcher imported Fabulously Optimized 6.5.0 and prepared Minecraft 1.21.1 with Fabric
0.19.3. A restart fixture left one replacement override published and an independent file with the same
bytes as a pending override. The previous package stopped Play at pack verification. The updated package
restored the original override, kept the installed release record and reached account selection on two cold
starts. Repair verified the installed files. The independent file, disabled mod and fixture world remained intact.
[Fabulously Optimized 6.5.0](https://modrinth.com/modpack/fabulously-optimized/version/6.5.0)

The Windows x64 console Host extracted from the NSIS candidate built from `be2d99bc9ed` installed the
same release directly from Modrinth under Wine. All 50 required downloads matched the published SHA-512
digests. The Host prepared Minecraft with Fabric 0.19.3 using its verified game resource cache and
routed a damaged JAR and missing nested override to pack repair. Repair restored both files and
preserved a player-edited configuration, a manual disabled file and both test worlds. The original
instance reached account selection again after the Host restarted. Export preserved the pack manifest
and original overrides. Re-importing that archive created a separate instance with only the selected
world and kept both source worlds intact.
NSIS setup reported Launcher running in the isolated Wine prefix and did not install.
The tested Host came from the verified installer payload. Native Windows setup and licensed gameplay remain pending.

The packaged Linux Launcher prepared official Forge 47.4.10 on Minecraft 1.20.1 with Eclipse Temurin 17,
and official NeoForge 21.1.206 on Minecraft 1.21.1 with managed Java 21. In each instance, a same-size change
to the generated client JAR opened installation repair from the launch log. Repair verified the generated
files, retained the instance and its saved world bytes, and the next Play attempt reached account selection.

The standalone Windows x64 Host under Wine prepared the same official Forge and NeoForge releases with
Mojang's managed Java 17 and 21 respectively. The previous Host failed with `EFAULT` while removing a
nested processor staging directory. Retrying both failed installations with the updated Host removed those
directories, kept an unrelated entry and verified all seven generated files for each loader. After a
same-size change to each generated client JAR and, separately, removal of its output checksum record,
launch reported installation repair. The Host restored the files and checksum records, kept the original
instances and world files, and returned to account selection. Licensed sign-in and world entry on
native Windows remain unverified.

The packaged Linux Launcher selected official Forge 66.1.9 and NeoForge 26.3.0.115 for Minecraft 26.3 from
their live catalogues and prepared both with Mojang's Java 25. A one-byte change to each generated client JAR
led from Play to the installation repair. Repair verified the generated files and kept the pinned release
and world bytes. A successful repair dismissed the installation alert and kept the previous report in Logs.
Play then opened account selection for each instance.
The same flow passed for Forge 52.1.21 on Minecraft 1.21.1 after selecting Eclipse Temurin 21.0.13.1+2.
Mojang's managed Java 21 on the Fedora test host failed Forge's published checksum for an intermediate JAR.

In the packaged Linux Launcher with the same official 26.3 releases, changing the preparation cache alone
left the installed output list usable. Changing the installed Forge list or removing the NeoForge list
opened Installation from the launch log. Verify and repair restored the complete list and its digest.
The selected releases and saved world bytes were preserved, and Play returned to account selection.
The desktop transport fixture also repaired a damaged NeoForge output without a published hash and added
the digest to an older installation record.

The packaged Linux Launcher changed a Minecraft 26.3 Forge 66.1.9 instance to NeoForge 26.3.0.115. While
a nested disabled JAR was present, the picker offered a separate copy. The copy contained the selected XMCL
world, with matching level and region bytes, and left the source world, sibling world and JAR intact. The host
refused an in-place change when the JAR was restored after the player opened confirmation. After a fresh
check with the JAR removed, in-place change kept the instance ID, both worlds and a backup marked with the
old Forge version. The picker also required a separate copy to downgrade the instance with worlds to 1.21.1.

The packaged Linux Launcher verified an official Minecraft 1.21.1 instance using Java 21, then prepared
Minecraft 26.3 as a separate copy using Java 25 selected in the desktop picker. A failed Java 21 attempt
retained the selected version, Java and world after a full Launcher restart. The retry reproduced the
compatibility error, and replacing Java prepared the copy with only the selected world. The original
instance record and both original worlds matched their previous bytes. An in-place change then applied
managed Java 25 with Minecraft 26.3 and kept a world backup labelled with the previous release. The
desktop bridge rejected a path that had not been chosen for the selected release.

The packaged Linux Launcher previewed Mercury Forge Beta 1.0.0 from Modrinth and rejected Java 21 for
its Minecraft 1.20.1 release before publishing an instance. Cancelling a controlled Java probe stopped
the probe and kept the same pack preview. Choosing Temurin 17 then installed the pack. A separate local
archive import copied only the selected world, retained its level and region bytes, and kept the original
worlds available. The imported instance prepared official Forge 47.2.17 and Play reached account selection.

On Linux, the packaged Electron archive installed Mercury Fabric Beta 1.0.0 from Modrinth and prepared its
official Minecraft 1.20.1 resources. Play detected a change to a required JAR of the same size and focused
the Packs tab from the launch report. Repair restored the published SHA-512 using the installed manifest.
The version, edited configuration, independent mod and world were preserved. A second verification kept
the same pack record, and Play reached account selection. The compact dark layout also verified that a successful
repair clears the pack failure from the instance banner, preserves the launch log and leaves account failures visible.
[Mercury Fabric release](https://modrinth.com/modpack/mercury-performance/version/hfSow7J1)

On Linux, the packaged Launcher previewed the XMCL sample world, preserved an existing world with the same
folder name, backed up the imported world and exported it to ZIP. The ZIP imported into a separate instance
with matching level and region bytes. Editing the copy left the source unchanged. These checks passed in the
compact dark and desktop-width light layouts.
[XMCL world fixture](https://github.com/Voxelum/minecraft-launcher-core-node/tree/154e2719b1ac962631d80ae4a280382f4f1ac09d/mock/saves/sample-map)

Both layouts also imported the XMCL sample directly from a folder. Launcher rejected a same-size change made
after preview and preserved an existing world with the same name. The copy retained the level and region bytes
and an empty directory, skipped the source lock, and round-tripped through backup and ZIP transfer. Editing the
new instance left both the first copy and the original world intact.

The windowless Host CLI exercised the same folder and ZIP transfer, including stale source and destination
reviews, explicit approval for a newer world, and a populated destination. The Windows console host under
Wine round-tripped the XMCL sample between two instances with matching level and region bytes. Its exported
ZIP omitted the runtime lock file, and editing the receiving copy left the earlier world and source intact.
The packaged Linux Saves panel added the CLI-imported world to its selection without a reload and then
imported the same fixture through the desktop picker.

The compiled Linux Host interrupted both folder and ZIP import after files reached staging. It interrupted
ZIP export while the archive was being written. Staged files were cleared, and retries succeeded with the
original level data. A built Linux Electron window cancelled an active copy by keyboard in dark and light
layouts, kept the preview and imported the same world on retry. It also cancelled an active ZIP export.
Under Wine, the exact Windows NSIS Host round-tripped the XMCL world and cleared a later folder import
when its automation client disconnected during copying. Native Windows desktop and Ctrl+C checks remain open.

Compiled Linux and Windows hosts preserved a source ZIP beside the staged world and handled a new name
conflict after files reached staging. A fresh preview suggested the next available name and imported the
original level data. The built Linux desktop accepted that suggestion through the world form and kept an
explicit conflicting name available for editing. The Windows binary under Wine also declined a direct
rename onto an existing empty directory. A syscall-entry check created an empty destination after
the compiled Linux Host's final check. The Linux Host preserved the directory and its inode,
cleared staging and published the world under a fresh name on retry. The standalone Host also
imported with an empty executable search path. The built Linux desktop ran the same publication
operation through its Bun helper.
[Windows directory rename](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw#parameters)

The packaged Linux Launcher read Minecraft 1.10.2 from the XMCL sample's `level.dat` and warned when
the destination selected 1.9.4. Both layouts required keyboard-accessible confirmation for folder and ZIP
imports. Cancelling published no world. Confirmed imports preserved the sample's level and region hashes
and an existing sibling world. A 1.21.1 destination imported the same sample without confirmation.

Packaged Saves backed up a selected XMCL world whose folder name starts with a space, exported its original
region data in a ZIP, and restored the selected world without changing the other world in the instance.

The packaged Linux Launcher exported a selected XMCL sample world from a Minecraft 26.3 instance and
imported it into one configured for 1.21.1. Cancelling or sending missing or stale version confirmation kept
the live world bytes intact and created no recovery snapshot. Confirming restored only that world and kept
the other world intact. The resulting 1.21.1 recovery snapshot restored the previous bytes without a version
warning. A matching 26.3 destination also used the ordinary restore flow.

The packaged Linux Launcher exported the XMCL 1.10.2 sample from an instance configured for 1.9.4. The portable
backup still recorded the source instance setting. After import into another 1.9.4 instance, restore preview found
the newer release in the level data and required confirmation. Cancelling kept the live worlds and backup history.
Confirmation restored the selected world and preserved its sibling. The recovery snapshot restored the previous
world, and a separate 1.21.1 instance restored the same portable backup without a version warning.

The packaged Linux Launcher detected a one-byte change inside an XMCL region file whose size was unchanged.
Restore kept the selected live world and its sibling and created no recovery snapshot. Export published no
portable folder. The same Save history restored an intact backup and its recovery snapshot while preserving
the sibling world. The failure and recovery were exercised in the compact dark and desktop-width light layouts.

The underlying comparisons and pinned reference sources are in the [research report](../research/launcher-overlay-codex.md).

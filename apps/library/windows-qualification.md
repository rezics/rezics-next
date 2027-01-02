# Windows release qualification

Use an unlocked, dedicated Windows x64 desktop with WebView2 and the release candidate. Run the
[standalone Overlay qualification](../overlay/README.md#standalone-window-fixture), then point the Library
mode at the unpacked executable. For an installer release, install the same candidate on the test machine
and repeat with the installed executable and its adjacent resources.

```powershell
powershell.exe -NoProfile -File apps/overlay/tools/qualify-windows.ps1 -Mode Library -Library 'apps/library/.temp/installers/win-unpacked/REZICS Library.exe'
```

In **Library**, choose **Import game** and **Other local game**, and select the printed fixture executable in the
native picker. Import and play it. The script reserves the default Overlay shortcut in a fixture process,
checks the conflict, selects F9 in Library and opens and closes Overlay over the same game. It releases
the reservation and checks the default shortcut again. It runs the packaged host command and checks that
the disposable desktop profile reports the same local instance. It then closes the game and observes the exit log and
automatic backup. When prompted, preview that backup
in **Saves** and restore it. The script compares the restored checkpoint and checks the recovery snapshot.
It writes evidence and the disposable profile under `.temp/windows-qualification` and closes the
processes it started or identified as its own fixture children. Use its isolated library and save folder
for this run.

## Controller evidence

Record controller model, mapping, Windows build, Library build, Overlay build and display scale.
Label simulated input separately. With only a controller at 1280 × 800, select a long title,
inspect it, review and start an install, pause and resume from Task Hub. Compare conflicting
saves and confirm only the reviewed version. Repeat after a disconnect with confirm held,
after switching windows, with swapped buttons and at 125% scale. Verify that restoring focus
alone never approves an action. Enable controller access, open Overlay with View + Menu,
scroll notes, pin and reopen, close and confirm return to the same window. With the option off
the chord must have no effect. Record pass, failure or unavailable for each step. Do not claim
support for untested devices, builds, external sign-in or system dialogs.

## Provider qualification

The fixture uses loopback catalogue and web origins. Record official provider and licensed-account
qualification separately on the packaged Windows candidate with a disposable library and test worlds.
Package the approved Microsoft public-client ID and use a tester-owned licensed Minecraft Java account.
The installed Library app reads the client ID from `resources/minecraft-client-id.txt`. A package built before
approval can run the local fixtures. Evidence mode reports its authentication configuration as blocked.
The tester completes device sign-in themselves. Reload Library with a code pending, then approve in
the browser. Check that Library shows the same code before approval and the verified profile after
approval. Keep the device code, account secrets and encrypted account files out of the evidence.

Cover the current stable Vanilla release, Fabric on Minecraft 1.21.1, Forge on 1.20.1, and NeoForge on
1.21.1. Record the exact Minecraft, loader and Java selections, Windows build, candidate digest, and
entry into a test world after sign-in and after a second launch. Exercise cancellation and retry,
verification and repair of a controlled damaged download, compatible mods or pack state where the lane
supports them, and a selected-world restore with a sibling world present. Record failures and their
actual diagnostic or preparation states. Use the same test profile for first launch and relaunch.
The [desktop area](../../docs/areas/launcher.md) defines the release conditions for this evidence.

Keep the two native fixture reports and a `licensed-minecraft.json` record together. The evidence command
reads `qualification.json` from the report directory and its immediate subdirectories. It compares artifact
hashes with the supplied Library executable, its headless executable and its packaged resources, including the Minecraft client ID file.

```powershell
powershell.exe -NoProfile -File apps/overlay/tools/qualify-windows.ps1 -Mode Evidence -Library 'apps/library/.temp/installers/win-unpacked/REZICS Library.exe' -EvidenceDirectory '.temp/windows-qualification'
```

Create the licensed record from the actual tester's results. Set `schemaVersion` to `1`, `platform` to
`windows-x64`, and copy the evidence command's `artifacts` object for that candidate. For a native attempt,
record `runtime` as `native` and `windowsBuild` as a string such as `26100.1234` with the actual build number.
Use a `lanes` array with one entry for each `loader` of `vanilla`, `fabric`, `forge`, and `neoforge`.
Each entry has a `status` of `passed`, `failed`, or `blocked`. Include a brief non-sensitive `reason` for a
failure or missing prerequisite. When all entries are blocked, the Windows build and runtime can be omitted.

For a passing lane record the exact `gameVersion`, the `loaderVersion` for a modded lane, and
`java` with a `policy` of `managed` or `custom` and a numeric `major`. For current stable Vanilla set
`releaseType` to `release` after comparing the picker to the released version. In each lane, `checks`
lists the outcomes observed.

- `licensed-sign-in`, `install-or-import`, `progress`, `cancel-and-retry`, and `repair`.
- `world-entry`, `second-launch`, and `selected-world-restore`.
- For modded lanes add `compatible-content` and `content-interruption-and-retry`.

Evidence mode can run on other hosts with PowerShell. It checks recorded outcomes and candidate identity.
It reports missing files or lanes, unverified or mismatched reports, and recorded blockers or failures
separately. A nonzero exit means the evidence is incomplete. Keep the native results and relevant test
observations for review.

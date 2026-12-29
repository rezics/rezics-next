---
title: "Launcher in REZICS Library"
description: "Run local games and tools, keep separate installations and choose which records to connect to REZICS."
---

Launcher manages installations and execution in [REZICS Library](library.md) for Windows x64.
Choose a game in **Library** to play or manage its installation. Choose **Offline mode**
to organize installations, mods and backups without a REZICS account. Each game
can still require its own downloads, licence or sign-in.

## Set up this computer

- In **Library**, choose **Import a game** from the **All** or **Games** workspace.
  Check the executable, working directory and save folders. If you have two versions,
  select the right installation before you play or restore a backup. For Minecraft Java,
  check the game version, loader, mods and pack dependencies together. Microsoft
  authorization is separate.
- Choose **Servers** to add an address or find a server in REZICS or an extension list.
  Select **View** to copy the address or [join with Minecraft Java](../../capabilities/launcher/game-servers.md#check-or-join).
- For a visual novel, open **Reading journal** to record routes, notes and a rating.
  Each installation keeps its own journal. Anyone with access to the local profile
  can read the files.
- Use **Add to library → Add tool** to save a shortcut to an installed application.
  Choose **Workspaces** in the item's menu to put it beside the games you play.

## Recover a moved local game

1. In **Library**, choose **All** and search for the title, platform, Steam AppID or installation ID.
   Try `Steam 12345` to narrow a numeric search. Two copies can share a title, a Subject
   and even an AppID. Compare their short IDs and last played dates, then check the old
   paths in **Overview**. If you archived the copy, restore it from **Archived instances**
   first. Importing a second copy gives it a separate history.
2. Close the game. Choose **Locate game** in **Overview** or the failed launch log. If the
   old program still works, use **Edit settings**. Choose the replacement `.exe`. By default,
   the working folder follows the program and the save folder is `saves` inside that folder.
   Custom folders stay where they were. Choose their new locations if you moved them too.
   The save folder tells Launcher where to back up files. The game controls where it writes them.
3. Choose **Review locations**. Check the installation ID and all three paths. If another
   installation uses the program, open that copy in Library, restore it from **Archived instances**
   or pick a different file. **Back to settings → Discard draft** leaves the original paths in place.
   **Save settings** checks again and keeps the installation and its history. All game files
   and saves stay on disk where they are.
4. Choose **Open save history**. If progress is missing, choose **Preview restore** for a
   backup from this installation. Match the original default or custom folder setting. Check
   the destination and any other games sharing it. **Cancel** leaves current progress intact.
   **Restore this backup** keeps replaced saves in a **Before restore** backup.

If neither the old save files nor a backup survived, locating the game cannot recreate
progress. Visual novels have their own folder review. For a managed release use **Repair game**.

## Compare time across installations

Suppose you play two translations of one visual novel. Link each installation to
the same [Subject](../knowledge/catalogue.md) if you want to track the work as a
whole. Enable **Game Footprints** before playing. In the journal, **Check recorded
time** totals completed local runs linked to that Subject, even across installations.
It leaves the two route checklists and ratings separate. Earlier unrecorded play
and the running session are outside the total.

## Connect a device

Where online access is available, use **Device access** to review the account and
permissions. A browser can be signed in to a different account.

- **REZICS online → Assets** lists saved creative assets, versions, packages and releases.
  [Copy a local file into a project](../../capabilities/launcher/library-sources.md#my-assets)
  from a specific version or release. Review the file's licence separately.
- In **Library**, choose **Add to library → Find a game → Games I own** to browse
  [your games by platform](../../capabilities/launcher/library-sources.md#games-i-own).
  **Installed only** matches by Subject. Manage [saved sources](../../capabilities/launcher/library-sources.md#choose-and-read-sources)
  in **REZICS online**. Installing a game creates no asset in [Inventory](../economy/inventory.md).
- Export completed runs for [Footprints](../personal/footprints.md), or use **Activity → Local runs**.
  On a shared computer, select only your runs. Choose **Queue private upload**, check
  the destination and choose **Send now**. Recording, signing in and reconnecting
  never send runs on their own. Progress and a [Global rating](../community/reviews.md)
  each need a separate decision.

## Add game support

In **Extensions**, review a signed REZICS listing, GitHub release or local package.
Check the version, dependencies and requested permissions before installing. You can
disable an extension and keep its layout preference. [Overlay](overlay.md) provides
in-game controls for supported sessions. See the [games guide](../guides/games.md)
for more about finding and using a game.

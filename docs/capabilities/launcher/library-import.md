# Import games from a folder

Open **Import a game → Scan a folder**. Select **Choose games folder** for a game or a directory of games.
For a Steam library, use **Choose steamapps** to open the `steamapps` folder itself. Repeat for
libraries on other drives. Nothing is selected by default.

Check the full path of each file you trust. If several candidates appear together, choose the one you
normally play or skip that game. Edit its library name, then use **Review selection** and **Add to library**.
The selected executable’s own folder becomes its working folder. You can change it later
in local game settings. The single-file and visual novel import paths remain available.

An active or archived local game or visual novel using the same executable is marked in the review,
even with a different working folder. Restore an archived game from Archived instances. Successful
rows remain in the library if another row fails. Retry only the remaining rows. If a file changed or
moved, scan again. Import creates local launcher entries and leaves the original files in place.

## Import into a collection

Use **Add to** inside a manual collection or Favorites, then choose **Import a game**. Both the folder
and Steam scans add confirmed games to that collection. For visual novels, select **Visual novel**
under **Game type** and choose **Scan a visual novel folder**. You can also start that scan in the
Visual novels collection. Check an installed game explicitly to add it back to the collection.
Its existing name and cover stay in place. Archived games must be restored first. Dynamic collections
continue to follow their filters.

Each confirmed batch saves its successful selections before you leave the review or scan another
folder. Retry failed rows separately. Cancelling a scan or editing the selection adds nothing.
If the library changed, review the listed games and choose **Retry collection** to update membership
without importing the files again. **Continue without adding** leaves those entries in All games.
If the original collection was deleted, choose a different collection and use **Add existing instances**.

For each new Steam installation, Launcher saves the reviewed AppID and Steam source alongside its
stable local ID. Rescanning preserves existing entries. Use **Settings → Installed from** to correct a
previous import or label a game from another store. Steam allows an optional numeric AppID. Changing
to another source clears that ID. To select a public platform during single-file import or later in
settings, use [Other platform](library.md#installation-and-ownership). The platform and the game each
have their own Subject ID.
A Steam scan does not read your purchases or create Library copies. To match a local game to a title
in [Library sources](library-sources.md), set its REZICS Subject ID in game settings.

## Optional Steam covers

On **Confirm games**, select **Choose librarycache** and open the `appcache/librarycache` folder
inside your Steam installation. This is a separate choice even if both folders are on the same drive.
Launcher only looks for portraits for the selected games. Review the previews, uncheck **Use this cover**
to leave a picture out, or select **Skip covers**. You can also go straight to **Add to library** without
choosing any cache folder.

Launcher saves a local copy of each checked preview for newly added games. Existing covers stay in place.
Missing, damaged or changed pictures do not prevent game import. Change or reset the cover later in the
library. Launcher never downloads replacement pictures or writes to Steam’s cache.

## What Launcher can find

Folder scans group candidates by containing directory. Steam scans read only directly contained
`appmanifest_<number>.acf` files, checking the top-level AppState identifier against the filename.
Steam must also set the FullyInstalled bit in the top-level `StateFlags`. A paused download can leave
an executable behind. The name and one safe install directory component identify the game under
`steamapps/common`. If Steam changes the manifest before registration, scan again to review the new installation.
Nested configuration, owner IDs, launch paths and command lines have no role in discovery.
Missing or unsupported installations can appear without a selectable file.

Windows candidates end in `.exe`. Linux candidates have execute bits and either a supported native
suffix (`.AppImage`, `.x86`, `.x86_64` or `.aarch64`) or no extension. Filename filters skip common
launchers, installers, helpers, crash reporters and credential files. A match cannot establish that
a file is safe or that it will run. Use the single-file picker for a trusted executable the scan misses.

Discovery and import work offline. Neither operation starts programs, calls Steam, requests credentials,
modifies manifests or installs game files. Playing a local entry later opens the selected file directly.
A license, Steam or other DRM may still be required. Use Steam to play games that require its launch flow.

## Host boundaries and limits

Only the native folder picker supplies the root. The host rejects drive roots, UNC paths, links,
different devices below the root and canonical path changes. Linux scans require a recognized local
filesystem and exclude FUSE mounts. Use a local disk. Filesystem checks cannot reliably distinguish
every virtual mount from a local drive.
The scan excludes Library storage, hidden descendants and known private or support directories.
It checks file metadata without reading executable contents. Manifest reads use regular, single-link
files and a bounded handle read.

A cancellable pass inspects up to 8,192 entries in 512 folders, at most four levels below the selected
folder or each Steam install directory. It offers up to 256 files. Each Steam batch reads up to 24
manifests of 64 KiB each, with one filename of lookahead. A batch can contain no playable games.
Choose **Scan next batch** after adding or clearing the current selection. **Pause scan** keeps the
previous review and its place in this folder. Closing the picker ends the scan. If Steam changes the
directory, choose it again. Files and manifests are checked again when you add the selected games.

Choose each drive’s steamapps folder separately. Existing executable paths are marked as duplicates.
A matching AppID at a different path can be a second copy or a move. For a move, update the original
game’s executable in Settings to keep its local ID, history and Steam source. Adding the file separately
creates another installation. The AppID alone never redirects a saved executable.

Cover discovery uses the same local path and regular file checks. It reads exact JPEG and PNG portrait
names in the app’s numeric directory, a single 40-character hexadecimal subdirectory or a flat file
prefixed with the numeric ID. It never enumerates the cache root. A pass allows 512 folder checks and
2,048 directory entries, at most 64 per app. Each image is limited to 2 MiB and 2,048 pixels in height,
with 12 MiB of source data per pass. The renderer decodes one portrait at a time and retains at most
16 MiB of WebP covers, each up to 900 pixels tall, plus small previews. Editing the selection discards
those previews.

A fresh game folder picker request or renderer teardown invalidates the earlier review. Confirmation accepts only
its token and selected candidate IDs and names. The host checks the path and file identity, size and
change timestamps again before recording each entry. This detects stale choices. It cannot authenticate
an executable or prevent concurrent changes to a game folder. Local registration checks for duplicates
under the installation lock. Retrying an acknowledged row in the same review returns its prior result.

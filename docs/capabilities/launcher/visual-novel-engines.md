# Visual novel engine inspection

Use **Visual novel** for one game or **Scan a visual novel folder** for a collection. Check the
executable and title before importing. If the scanner misses a game, choose its trusted executable
directly. Set a different working folder when a runtime reads data from another directory.

Inspection works offline. It opens no web pages, starts no programs and changes no game files.
A detected engine identifies a package layout. It cannot establish that a particular executable is
safe, licensed or playable. Keep the runtime, fonts and game files supplied by the publisher.

## Save folders

For TyranoScript and NScripter, **Suggested folder** is a lead to review. Save once in the game,
quit it and check where progress changed. Choose **Save folder** only if that folder holds saves
you want to manage. A selected folder takes precedence over detection. Leaving it empty keeps
these two engines out of automatic save handling.

| Inspection result                 | Where to look                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| TyranoScript with file storage    | Check for `.sav` files beside the game. Leave the field empty if they share the installation folder.                                              |
| TyranoScript with browser storage | The runtime manages its profile. Use a separate export folder if the game provides one. Avoid selecting the browser profile.                      |
| NScripter / ONScripter            | Check the suggested `savedir` folder or look for `save*.dat` near the game data. Other files can hold settings, global progress and read history. |

The [TyranoScript storage code](https://github.com/ShikemokuMK/tyranoscript/blob/master/tyrano/libs.js)
explains its file and browser modes. The [ONScripter manual](https://ogapee.github.io/www/onscripter_en.html)
lists the files it updates. An ONScripter `sav` subfolder alone may contain only compatibility copies.
Save formats can vary between runtimes. Keep an independent copy before changing engines.

## How discovery works

[PotatoVN](https://github.com/GoldenPotato137/PotatoVN) supports scanning game folders and managing
saves. [Vnite](https://github.com/ximu3/vnite) lets scanners vary by collection layout and source.
Launcher keeps local engine detection separate from library registration, online catalog matching
and save selection. The provider reports display metadata, directories belonging to the package and
optional evidence for the launch file. Single-game inspection and collection scans share this result.

Ren’Py and KiriKiri retain their existing precedence. Other providers inspect a Windows executable
or a recognized extensionless runtime. A runtime name alone cannot identify a game. A named
runtime with matching package evidence gets preference over a renamed candidate on a compatible
platform. A tie, an incomplete scan or an existing registration prevents preselection. A renamed
executable in a folder matching both additional engines stays unidentified.

### TyranoScript and compatible TyranoBuilder exports

The [NW.js distribution guide](https://github.com/nwjs/nw.js/blob/main/docs/For%20Users/Package%20and%20Distribute.md)
describes loose files, a `package.nw` directory and ZIP packages beside `nw.exe` or `nw`. The provider
accepts those layouts. It checks a [local manifest](https://github.com/nwjs/nw.js/blob/main/docs/References/Manifest%20Format.md)
with a package name and `index.html`, `./index.html` or the
[TyranoScript template entry](https://github.com/ShikemokuMK/tyranoscript/blob/master/package.json)
`app://./index.html`. Both the page and `tyrano/plugins/kag/kag.js` must be present. Inspection
never interprets the HTML or JavaScript.

The [configuration template](https://github.com/ShikemokuMK/tyranoscript/blob/master/data/system/Config.tjs)
and [configuration reader](https://github.com/ShikemokuMK/tyranoscript/blob/master/tyrano/plugins/kag/kag.parser.js)
define the semicolon-prefixed fields. Detection requires a project ID and configuration version.
The display uses the literal title and game version where available. It ignores template defaults,
duplicate fields and computed values. The scan skips package content and NW.js support folders
such as `locales`, `swiftshader` and `node_modules`.

Only the manifest and configuration are decoded, each limited to 64 KiB. ZIP inspection limits
the package to 4 GiB, 16,384 entries and 8 MiB from the central directory to the end of the file.
Required entries must be unique, regular and unencrypted. Metadata stays in memory. There is no
extraction. Embedded executables with appended archives, Electron ASAR packages, custom startup
scripts and protected exports may need manual import.

### NScripter and ONScripter

The [ONScripter manual](https://ogapee.github.io/www/onscripter_en.html) describes script and archive
placement relative to the working folder. The provider recognizes `nscr`, `nscripter` and `onscripter`
with or without `.exe`. It checks complete lines in the first 64 KiB of `0.txt` or `00.txt`, trying UTF-8
and then Shift-JIS. It requires the ordered `*define`, `game` and `*start` markers described in the
[NScripter command reference](https://kaisernet.org/onscripter/api/NScrAPI.html). Only plain quoted
`caption` and `savedir` declarations in that block can supply values. INI files, expressions and
commands are never evaluated.

Following the [runtime’s savedir handling](https://github.com/ogapee/onscripter/blob/master/ScriptParser_command.cpp),
the suggestion must already exist. Launcher accepts up to three safe relative components and
checks each directory for links. It excludes the standard `sav` support folder from nested discovery.
For opaque scripts, `nscript.dat` requires a companion `arc.sar`, `arc.nsa` or `00.ns2` archive, using
the [runtime archive naming scheme](https://github.com/ogapee/onscripter/blob/master/NsaReader.cpp).
Only presence and file metadata are checked. Custom archive paths, split headers and other encodings
may require manual entry.

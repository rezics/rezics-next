# Visual novels as a first-class local library

[Current contract](../../capabilities/launcher/README.md#visual-novels)

A reader has two editions of one story, a language patch, a launcher that exits before the game and
an unfinished route. **Keep one local record per installation.** Let both records point to the same
work. Keep launch choices, a reading journal and confirmed save locations with the installation. A
title correction must leave all three intact. The [local library](../../capabilities/launcher/README.md) and [save owner](../../capabilities/launcher/saves.md)
decide product behavior.

## Market evidence

Public documentation and pinned source inspected 2026-12-12. These twenty comparisons include managers,
catalogues, launch tools and runtimes. Source links identify the revision. Licence labels cover the
linked project or component only. No third-party program was installed or run. The name EndGame did
not identify a unique VN manager in primary sources, so GalgameManager covers the alternative workflow.

| Manager or service | Observed choice | What to carry into Launcher |
| --- | --- | --- |
| [PotatoVN](https://github.com/GoldenPotato137/PotatoVN/blob/a8b8f269130ffe54ae7fe7b036c7b77e661c2451/README.md#L20-L26) · [Apache-2.0](https://github.com/GoldenPotato137/PotatoVN/blob/a8b8f269130ffe54ae7fe7b036c7b77e661c2451/LICENSE) | Folder scanning and Bangumi/VNDB lookup coexist with save sync through a separate sync tool. | Import locally first. Report metadata and backup readiness independently. |
| [Vnite](https://github.com/ximu3/vnite/blob/3a19f06b7836f45e552d08e8a20b1428e5ca25b0/README.md#L27-L39) · [GPLv3](https://github.com/ximu3/vnite/blob/3a19f06b7836f45e552d08e8a20b1428e5ca25b0/LICENSE) | Each scanner can select sources and folder layout. Metadata transformations, launch methods and session timing are separate. | Preview changed fields and preserve manual values on rescan. |
| [ReinaManager](https://github.com/huoshen80/ReinaManager/blob/1ab96a89735f8cb54d17a9f603868ecc6dcb59b1/README.md#L46-L57) · [AGPLv3](https://github.com/huoshen80/ReinaManager/blob/1ab96a89735f8cb54d17a9f603868ecc6dcb59b1/LICENSE) | Groups, play history, batch metadata editing, backup and locale tools coexist. | A bulk edit needs a per-installation outcome and a way to retry only failures. |
| [GalgameManager](https://github.com/lxl66566/GalgameManager/blob/71d024ae78da53a33f40f74b006a98235f06f5f5/docs/README-en.md#L5-L15) · [MIT](https://github.com/lxl66566/GalgameManager/blob/71d024ae78da53a33f40f74b006a98235f06f5f5/LICENSE) | Device-specific paths, restore and foreground time tracking. | Show whether a duration measures active focus or an entire process session. Keep machine paths local. |
| [Playnite](https://api.playnite.link/docs/manual/library/games/gameActions.html) | Several play actions can coexist with tools that do not count as play. Tracking mode belongs to the action. | Offer the patched game binary as a target. Running configuration should leave reading time unchanged. |
| [itch app](https://itch.io/docs/itch/integrating/manifest.html) | Manifests describe alternative actions, arguments and platform choices. | Display named targets. Require a local choice before running an unfamiliar entry. |
| [ScummVM](https://docs.scummvm.org/en/latest/settings/paths.html) | Game-specific path settings distinguish game files, extras and saves. | Display the effective save path and its source. Reset an override without deleting data. |
| [Bangumi](https://bgm.tv/game/list/bogoo/on_hold) | A game shelf shows counted play states, ratings, tags and dates. | Use status to find a story again. A completed route can coexist with a story still in progress. |
| [VNDB Kana](https://api.vndb.org/kana) | Title search can match aliases and releases. Separate release filters, partial dates and spoiler levels are available. | Display competing candidates with original title, developer and date. Preserve year-only dates. |
| [Steam Cloud](https://partner.steamgames.com/doc/features/cloud) | Auto-Cloud scopes files with platform roots, patterns and subdirectories. | Avoid broad folder sync. Warn when an external sync client may rewrite restored saves. |

## Launch helpers and engines

| Reference | Evidence and design consequence |
| --- | --- |
| [LunaTranslator](https://github.com/HIllya51/LunaTranslator/blob/b0a2b694bafb9facabb962c137487c332152f9ba/.github/README.md#L20-L36) · [GPLv3](https://github.com/HIllya51/LunaTranslator/blob/b0a2b694bafb9facabb962c137487c332152f9ba/LICENSE) | Offers local and online OCR engines. Let the reader choose an external reading tool separately. Never send captured text during import. |
| [Locale Emulator](https://xupefei.github.io/Locale-Emulator/) · [LGPLv3 with component exceptions](https://github.com/xupefei/Locale-Emulator/blob/2f3f30dc5169b3cf051af389ec1dcc52f167a93d/README.md#L37-L45) | The target executable must be 32-bit even on 64-bit Windows. Check the target and keep the direct launch choice. |
| [Locale Remulator](https://github.com/InWILL/Locale_Remulator/blob/79716fa1a0c4e2c1419db18ecba44ba901752f73/README.md#L8-L24) · [LGPLv3](https://github.com/InWILL/Locale_Remulator/blob/79716fa1a0c4e2c1419db18ecba44ba901752f73/LICENSE) | Addresses 64-bit applications and documents Windows dependencies. Check the actual helper installation and profile before offering it. Neither helper was qualified here. |
| [Ren'Py](https://renpy.org/doc/html/config.html#var-config.save_directory) | A configured save name can map two installations to one user directory. Show both local and user roots, including persistent progress. Flag shared destinations before restore. |
| [KiriKiri Z](https://github.com/krkrz/krkrz/blob/fd5c4baa6a2ef5978db1bd043634351f48667daf/base/win32/SysInitImpl.cpp#L1088-L1159) · [project and component terms](https://github.com/krkrz/krkrz/blob/fd5c4baa6a2ef5978db1bd043634351f48667daf/LICENSE) | Startup checks loose content, companion archives and embedded XP3 in order. Resolve candidates in engine order and leave protected or ambiguous metadata unknown. |
| [TyranoScript](https://github.com/ShikemokuMK/tyranoscript/blob/4868f30bca2d9bfdfd8239d9d1471e0ce7381730/data/system/Config.tjs#L166-L205) · [custom terms](https://github.com/ShikemokuMK/tyranoscript/blob/4868f30bca2d9bfdfd8239d9d1471e0ce7381730/LICENCE.txt) | File and Web Storage modes differ. A game may disallow replacing save data. Show a storage hint, avoid assuming portability and exclude browser profiles from automatic backup. |
| [ONScripter](https://ogapee.github.io/www/onscripter_en.html) · [JoiPlay fork](https://github.com/joiplay/Onscripter/blob/7e6473fa3a1385f7d3420b42d4c38c5b9579b790/README.md#L62-L78) · [GPLv2 licence file](https://github.com/joiplay/Onscripter/blob/7e6473fa3a1385f7d3420b42d4c38c5b9579b790/LICENSE) | A script and archives may share a writable directory with progress. The fork accepts separate game and save roots. Do not back up an entire install just because a script exists. |
| [Unity](https://docs.unity3d.com/kr/current/ScriptReference/Application-persistentDataPath.html) | Windows persistent data usually sits below LocalLow under company and product names. A Unity runtime alone identifies neither a VN nor its save files. |
| [Naninovel](https://naninovel.com/guide/state-management) | Distinguishes game, global and settings state. Names and serializers can change. Inspect the title's layout before proposing a save subset. |
| [Godot](https://docs.godotengine.org/en/stable/tutorials/io/data_paths.html) | A project can customize its user data directory. Provide manual selection when the project identity or layout cannot be verified. |

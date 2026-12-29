# Game launch, overlay and recovery references

[Current contract](../../capabilities/launcher/README.md)

A launcher can preserve the selected installation even when an overlay is unavailable. These reference projects address distribution, local files, the running process and overlays. [Launcher guide](../../capabilities/launcher/README.md)

## Reference source

Windows packaging also uses the linkage decision in the MIT-licensed `webview2-rs` clone at
`.reference/launcher/webview2-rs`. The pinned bindings link the loader statically on MSVC and import
`WebView2Loader.dll` on GNU targets. [WebView2 bindings source](https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/crates/bindings/src/lib.rs#L12-L23)

The table pins the revision, upstream
licence and source file examined for each. This was a source review. Native runtime behavior and integrations are
acceptance work. Steam Overlay, Visual Studio Marketplace, GitHub Releases, the Factorio Mod Portal and the
CurseForge platform are product or API references whose service implementations are not in the clone set.
[Factorio Mod Portal API](https://wiki.factorio.com/Mod_portal_API) ·
[CurseForge developer console](https://console.curseforge.com/)

CrustCore declares MIT and describes a port of parts of minecraft-java-core, whose source carries separate
commercial-use restrictions. Check the actual reused code and licence before adopting either implementation.

| Clone | Upstream licence | Pinned source | Observation |
| --- | --- | --- | --- |
| `vscode` | MIT | [`60385084191c`](https://github.com/microsoft/vscode/blob/60385084191c4017b47890036eabef4a92e1b570/src/vs/platform/extensionManagement/node/extensionManagementService.ts) | Checks compatibility and verifies downloaded extensions before extraction. |
| `vsce` | MIT | [`50a48d8a2250`](https://github.com/microsoft/vscode-vsce/blob/50a48d8a2250614e943a4c738bce6705976ce9ae/src/validation.ts) | Validates the host version range when packaging. |
| `openvsx` | EPL-2.0 | [`3025cb930b27`](https://github.com/eclipse-openvsx/openvsx/blob/3025cb930b2767229444e6890c965275e6c50349/server/src/main/java/org/eclipse/openvsx/LocalRegistryService.java) | Retrieves published versions and resolves download URLs through storage. |
| `electron` | MIT | [`c7ba9db453f3`](https://github.com/electron/electron/blob/c7ba9db453f3ed92b36c8e5b8dd6da2342bef1b3/docs/tutorial/offscreen-rendering.md) | Describes bitmap and GPU shared texture output and the native bridge requirement. |
| `cef` | BSD-3-Clause | [`e6035cfb3523`](https://github.com/chromiumembedded/cef/blob/e6035cfb35235e19ea5d5eae62c989b9ef0818dc/include/cef_render_handler.h) | Declares distinct software and accelerated paint callbacks. |
| `wry` | MIT OR Apache-2.0 | [`259b0969f367`](https://github.com/tauri-apps/wry/blob/259b0969f367b69ee2a54dbdaef033e24719afdd/examples/transparent.rs) | Creates a transparent native window and transparent WebView. |
| `tao` | Apache-2.0 | [`cc987583ab3a`](https://github.com/tauri-apps/tao/blob/cc987583ab3adec3e0691ea4c06bc13d908d78cf/src/platform_impl/windows/window_state.rs#L188) | Combined activation and focus state in the locked Windows event loop. |
| `egui` | MIT OR Apache-2.0 | [`d33dec58efd1`](https://github.com/emilk/egui/blob/d33dec58efd165add27acb9cddaf7e457eb5e64f/crates/egui/src/viewport.rs) | Provides a native immediate-mode viewport and window commands. |
| `wgpu` | MIT OR Apache-2.0 | [`0432ab7fb70b`](https://github.com/gfx-rs/wgpu/blob/0432ab7fb70b28cfbfbd77e0d4b2b0c43bc49f70/wgpu/src/api/surface.rs) | Provides surface configuration and frame presentation primitives. |
| `hudhook` | MIT | [`a08814e4957f`](https://github.com/veeenu/hudhook/blob/a08814e4957f7c9c9aa909c0f88c9a300ff5f2b4/src/hooks/mod.rs) | Separates graphics API backends for a native HUD. |
| `gamescope` | BSD-2-Clause | [`3738994fd253`](https://github.com/ValveSoftware/gamescope/blob/3738994fd253a1c775821625a2c20beb4f879f16/README.md) | Provides a Linux compositor deployment model. |
| `gameoverlay` | GPL-2.0 | [`9e90c45fa280`](https://github.com/momo5502/gameoverlay/blob/9e90c45fa280f2fb51a136df4ba94db3beffa6fe/src/backends/dxgi/dxgi_renderer.cpp) | Shows per-backend DXGI rendering work required for in-game composition. |
| `goverlay` | GPL-3.0 with additional terms | [`3ca1f040b180`](https://github.com/hiitiger/goverlay/blob/3ca1f040b180dc6ce84baca093c6f726748461ad/electron-overlay/index.d.ts) | Defines Electron window lifecycle and input integration types. |
| `glint` | MIT | [`6e990e89836e`](https://github.com/kewuamigo/glint-overlay/blob/6e990e89836e82d3badf69cacccf39cea3e8c9d7/docs/ARCHITECTURE.md) | Splits the launcher, game-side transport and browser host. |
| `wgpu-weld` | MPL-2.0 and component terms | [`9edccc08c4bf`](https://github.com/merely-made/wgpu-weld/blob/9edccc08c4bf75b4365fd61cd2f2d9ee96002fb0/welding/src/lib.rs) | Defines a Web-to-renderer library boundary for an offscreen experiment. |
| `dioxus` | MIT OR Apache-2.0 | [`97adf7915e1a`](https://github.com/DioxusLabs/dioxus/blob/97adf7915e1adfef4e2da436c9bd0b6add0dfa39/packages/desktop/src/webview.rs) | Hosts a Rust UI through a native WebView. |
| `slint` | Multiple licences in LICENSE.md | [`2dbdba11c33b`](https://github.com/slint-ui/slint/blob/2dbdba11c33b4334e0e4c3494a0bdb2707ef14a9/internal/backends/winit/lib.rs) | Uses a native window backend for Slint-rendered UI. |
| `shaderglass` | GPL-3.0 | [`12599475101d`](https://github.com/mausimus/ShaderGlass/blob/12599475101dc4e64eef11469f33efd653586ba2/ShaderGlass/ShaderWindow.cpp) | Changes hit testing and topmost placement of an external window. |
| `powertoys` | MIT | [`b1bb9bb89bff`](https://github.com/microsoft/PowerToys/blob/b1bb9bb89bff94a24e93bc0b8b59901e9879830d/src/modules/alwaysontop/AlwaysOnTop/AlwaysOnTop.cpp) | Registers a Windows hotkey and changes the target's topmost state. |
| `ludusavi` | MIT | [`c4c2ca9943e8`](https://github.com/mtkennerly/ludusavi/blob/c4c2ca9943e841a7c052a59e9757535e77e80e0a/src/scan/layout.rs#L1040) | Compares the current scan with its previous backup, skips unchanged data in ordinary backup planning, and records file hashes. |
| `ludusavi-manifest` | MIT | [`2b0e10c618ff`](https://github.com/mtkennerly/ludusavi-manifest/blob/2b0e10c618ff6b966ec8f129ebc9724b902410dd/src/manifest.rs) | Declares save data, platform and root distinctions. |
| `renpy` | MIT engine and bundled notices in sphinx/source/license.rst | [`5444c2dfed10`](https://github.com/renpy/renpy/blob/5444c2dfed103a6300d1cb9f299900a5c6d1adb3/sphinx/source/config.rst) | Documents configurable platform paths for save files. |
| `kirikiri` | BSD-style and third-party terms in LICENSE | [`fd5c4baa6a2e`](https://github.com/krkrz/krkrz/blob/fd5c4baa6a2ef5978db1bd043634351f48667daf/base/StorageIntf.cpp) | Provides a distinct storage abstraction and a useful test of user-selected paths. |
| `kirikiri2` | GPL and original terms in LICENSE and LICENSE.org.txt | [`dec49af97e17`](https://github.com/krkrz/krkr2/blob/dec49af97e174d31059c3ccd7efc700ba3c6b788/kirikiri2/trunk/kag3/template/system/Config.~new) | The legacy KAG3 template uses CP932 for the display title. |
| `kag3` | KAG3 terms in README.md | [`1f3ab309106d`](https://github.com/krkrz/kag3/blob/1f3ab309106d210e3169bbbe0fb4e066ae463b42/data/system/MainWindow.tjs#L283-L295) | The modern UTF-8 project resolves a relative KAG save path against the executable. |
| `xmcl` | MIT | [`14b1ac11e523`](https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-runtime/instanceIO/InstanceInstallService.ts) | Coordinates instance installation above reusable Minecraft libraries. |
| `xmcl-core` | MIT | [`154e2719b1ac`](https://github.com/Voxelum/minecraft-launcher-core-node/blob/154e2719b1ac962631d80ae4a280382f4f1ac09d/packages/core/launch.ts) | Builds arguments and starts Java with the instance working directory. |
| `portablemc` | Apache-2.0 | [`e1a5220e34ec`](https://github.com/theorzr/portablemc/blob/e1a5220e34ec82d5efd16a070eee440a85776e60/portablemc-cli/src/cmd/auth.rs) | Provides a CLI alternative to a Node library integration. |
| `mc-launcher-core` | MIT | [`838daff3e04c`](https://github.com/Star-tears/mc-launcher-core/blob/838daff3e04cfd04b77796f61a6d7d68a36b8aa6/src/launcher.rs) | Offers a Rust launcher facade and a second fallback candidate. |
| `crustcore` | MIT as declared by upstream | [`769a56a30e81`](https://github.com/Luuxis/CrustCore/blob/769a56a30e812c2a18d9243e821f8a985227dcf3/src/launcher/java.rs) | Implements platform-specific Java runtime selection. |
| `minecraft-java-core` | Custom Luuxis licence with commercial-use restrictions | [`fe8573f51689`](https://github.com/Luuxis/minecraft-java-core/blob/fe8573f516892f006423690b264d0dd2ae87b7c4/src/Launch.ts) | Shows the launch model referenced by CrustCore. Review each upstream separately for reuse. |
| `prism` | GPL-3.0-only and bundled notices in COPYING.md | [`5a52fca7e8e2`](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/LaunchController.cpp) | Coordinates launch steps at the instance level. |
| `modrinth` | AGPL-3.0-only server and GPL-3.0-only app | [`0444aa6d1f98`](https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/apps/labrinth/src/routes/v2/versions.rs) | Filters project versions by game version and loader. |
| `packwiz` | MIT | [`170b22d78595`](https://github.com/packwiz/packwiz/blob/170b22d785959dda5876b54b7f16e1b807a57fb6/core/index.go) | Maintains a pack file index with per-file hashes. |
| `fabric-loader` | Apache-2.0 | [`cb9523bc29ef`](https://github.com/FabricMC/fabric-loader/blob/cb9523bc29ef775c50b6aef5e43bc56927cd8e67/src/main/java/net/fabricmc/loader/impl/discovery/ModResolver.java) | Resolves actual loader candidates at game startup. |
| `neoforge` | LGPL-2.1-only | [`0da72d30889e`](https://github.com/neoforged/NeoForge/blob/0da72d30889eb4d37eebbb70c84b83701829a6b5/tests/src/main/resources/META-INF/neoforge.mods.toml) | Declares loader-specific mod and dependency metadata. |
| `thunderstore` | AGPL-3.0 | [`fc20b8d2eacc`](https://github.com/thunderstore-io/Thunderstore/blob/fc20b8d2eacc83bc5dbe0784402423fb06e81980/django/thunderstore/repository/models/package_version.py) | Stores release-specific package files and version facts. |
| `resolvo` | BSD-3-Clause | [`f8a5147b1d25`](https://github.com/prefix-dev/resolvo/blob/f8a5147b1d25399bda9a5b15efd8aa9c48d512b9/src/lib.rs) | Provides a separate solver boundary for later package ecosystems. |
| `cordis` | MIT | [`5e2e6c172335`](https://github.com/cordiverse/cordis/blob/5e2e6c172335d207d11289959322edaaba4447f0/packages/core/src/service.ts) | Provides runtime service context as a comparison for explicit capability wiring. |
| `extism` | BSD-3-Clause | [`051b765bb6ab`](https://github.com/extism/extism/blob/051b765bb6abe4fe95d5e4f489f03ad7b137edbc/runtime/src/plugin.rs) | Provides a WASM plugin runtime as a separate future decision. |
| `tokio` | MIT | [`717c508f9e9a`](https://github.com/tokio-rs/tokio/blob/717c508f9e9ac4317665ff1eb30f29c139ea6363/tokio-util/src/sync/cancellation_token.rs) | Shows cancellation as a lifecycle primitive. |
| `playnite` | MIT | [`8c08a305d68e`](https://github.com/JosefNemec/Playnite/blob/8c08a305d68e287e71984ea691239212a6046cf7/source/Playnite/Controllers/GameControllerFactory.cs) | Separates play, install and uninstall controller lifecycles. |

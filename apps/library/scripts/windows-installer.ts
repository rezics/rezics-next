import { resolve } from 'node:path';
import builder from 'electron-builder';
import manifest from '../package.json' with { type: 'json' };
import { libraryAppId, libraryHostExecutable } from '../src/shared/identity.ts';
import { minecraftClientResource } from '../src/shared/minecraft-client.ts';

const { Arch, build, Platform } = builder;
const resources = '.temp/resources';
const target = process.argv.includes('--unpacked') ? 'dir' : 'nsis';
const icon = resolve('.temp/app/library.ico');
const files = ['rezics-overlay.exe', minecraftClientResource];
if (process.argv.includes('--webview-loader')) files.push('WebView2Loader.dll');

await build({
  targets: Platform.WINDOWS.createTarget(target, Arch.x64),
  config: {
    appId: libraryAppId,
    executableName: manifest.productName,
    win: { icon },
    nsis: {
      include: resolve('scripts/windows-installer.nsh'),
      shortcutName: manifest.productName,
      installerIcon: icon,
      uninstallerIcon: icon,
    },
    directories: { output: '.temp/installers' },
    files: ['.temp/app/**/*', '!.temp/app/provider-child.cjs', 'package.json'],
    extraResources: [{ from: resources, to: '.', filter: files }],
    extraFiles: [
      { from: resources, to: '.', filter: [libraryHostExecutable] },
      { from: 'THIRD_PARTY_NOTICES.md', to: 'Library Host Notices.md' },
    ],
    npmRebuild: false,
  },
});

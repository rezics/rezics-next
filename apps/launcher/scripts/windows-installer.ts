import { resolve } from 'node:path';
import builder from 'electron-builder';
import { minecraftClientResource } from '../src/shared/minecraft-client.ts';

const { Arch, build, Platform } = builder;
const resources = '.temp/resources';
const target = process.argv.includes('--unpacked') ? 'dir' : 'nsis';
const icon = resolve('.temp/app/launcher.ico');
const hostCommand = 'rezics-launcher-host.exe';
const files = ['rezics-overlay.exe', minecraftClientResource];
if (process.argv.includes('--webview-loader')) files.push('WebView2Loader.dll');

await build({
  targets: Platform.WINDOWS.createTarget(target, Arch.x64),
  config: {
    appId: 'com.rezics.launcher',
    productName: 'REZICS Launcher',
    win: { icon },
    nsis: { include: resolve('scripts/windows-installer.nsh'), installerIcon: icon, uninstallerIcon: icon },
    directories: { output: '.temp/installers' },
    files: ['.temp/app/**/*', '!.temp/app/provider-child.cjs', 'package.json'],
    extraResources: [{ from: resources, to: '.', filter: files }],
    extraFiles: [
      { from: resources, to: '.', filter: [hostCommand] },
      { from: 'THIRD_PARTY_NOTICES.md', to: 'Launcher Host Notices.md' },
    ],
    npmRebuild: false,
  },
});

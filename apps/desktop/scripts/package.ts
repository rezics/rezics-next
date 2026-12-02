import { stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { archFromString, build, Platform } from 'electron-builder';

const development = process.argv.includes('--dev');
const desktopRoot = resolve(import.meta.dirname, '..');
const platformTargets: Partial<Record<NodeJS.Platform, string>> = { linux: 'AppImage', darwin: 'dmg', win32: 'nsis' };
const platformTarget = platformTargets[process.platform];
if (!platformTarget) throw new Error(`Desktop packaging is unavailable on ${process.platform}.`);

const projectRequire = createRequire(import.meta.url);
const installedDist = resolve(dirname(projectRequire.resolve('electron/package.json')), 'dist');
const overrideDist = process.env.ELECTRON_OVERRIDE_DIST_PATH;
const electronDist = overrideDist ? resolve(overrideDist) : installedDist;
const useInstalledDist = await stat(electronDist).then(
  (entry) => {
    if (!entry.isDirectory()) throw new Error('The Electron distribution must be a directory.');
    return true;
  },
  (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' && !overrideDist) return false;
    throw error;
  },
);

await build({
  projectDir: desktopRoot,
  publish: 'never',
  targets: Platform.current().createTarget(development ? 'dir' : platformTarget, archFromString(process.arch)),
  config: {
    appId: 'com.rezics.desktop',
    executableName: 'rezics-desktop',
    directories: { output: development ? '.temp/installers-dev' : '.temp/installers' },
    files: [
      'package.json',
      '.temp/app/main.mjs',
      '.temp/app/preload.cjs',
      '.temp/app/offline-book-preload.cjs',
      '.temp/app/offline-reader/**/*',
      '.temp/app/shell.html',
      '.temp/app/shell.css',
      '.temp/app/shell.js',
      ...(development ? ['.temp/app/origins.json'] : []),
    ],
    protocols: [{ name: 'REZICS Subject', schemes: ['rezics-desktop'] }],
    asar: true,
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: development,
      onlyLoadAppFromAsar: true,
    },
    linux: { category: 'Network', executableArgs: [] },
    nsis: { include: resolve(desktopRoot, 'scripts/windows-installer.nsh') },
    npmRebuild: false,
    ...(useInstalledDist ? { electronDist } : {}),
  },
});

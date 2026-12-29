import { mkdir, stat, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { libraryHostExecutable } from '../src/shared/identity';
import { minecraftClientResource, parseMinecraftClientId } from '../src/shared/minecraft-client';
import { readWindowsOverlayFiles } from './windows-overlay';

const overlay = resolve(process.env.REZICS_OVERLAY_PATH ?? '../overlay/target/release/rezics-overlay.exe');
const overlayFile = await stat(overlay).catch(() => undefined);
if (!overlayFile?.isFile() || !basename(overlay).toLowerCase().endsWith('.exe')) {
  throw new Error('Build the Windows Overlay first or set REZICS_OVERLAY_PATH to the built Windows executable.');
}
const overlayFiles = await readWindowsOverlayFiles(overlay);

const resources = '.temp/resources';
const configuredClient = process.env.REZICS_MINECRAFT_CLIENT_ID?.trim() ?? '';
const minecraftClient = parseMinecraftClientId(configuredClient);
if (configuredClient && !minecraftClient) {
  throw new Error('REZICS_MINECRAFT_CLIENT_ID must be the application (client) ID of the Microsoft public client.');
}
await mkdir(resources, { recursive: true });
const host = await Bun.build({
  entrypoints: ['scripts/packaged-host.ts'],
  compile: {
    // Native builds already have the exact locked x64 runtime, including canary builds.
    ...(process.platform === 'win32' && process.arch === 'x64'
      ? { executablePath: process.execPath }
      : { target: 'bun-windows-x64' as const }),
    outfile: resolve(resources, libraryHostExecutable),
    windows: { icon: resolve('.temp/app/library.ico') },
    autoloadDotenv: false,
    autoloadBunfig: false,
  },
  define: { REZICS_PACKAGED_LIBRARY_HOST: 'true' },
});
if (!host.success) throw new AggregateError(host.logs, 'Could not build the Windows Library host.');
await writeFile(`${resources}/rezics-overlay.exe`, overlayFiles.executable);
await writeFile(resolve(resources, minecraftClientResource), `${minecraftClient ?? ''}\n`);
if (overlayFiles.loader) {
  await writeFile(`${resources}/WebView2Loader.dll`, overlayFiles.loader);
}
// electron-builder uses process.execPath for its icon converter. Run it on Node,
// keeping Bun's native compiler for the host binary above.
const installer = spawn(
  'node',
  [
    'scripts/windows-installer.ts',
    ...(process.argv.includes('--unpacked') ? ['--unpacked'] : []),
    ...(overlayFiles.loader ? ['--webview-loader'] : []),
  ],
  { stdio: 'inherit' },
);
const [code] = await once(installer, 'exit');
if (code !== 0) throw new Error('Windows installer build failed.');

import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function desktopBinary() {
  if (process.env.REZICS_TEST_ELECTRON) return resolve(process.env.REZICS_TEST_ELECTRON);
  // Reading the package entrypoint directly would download Electron if it were missing.
  const directory = dirname(fileURLToPath(import.meta.resolve('electron')));
  const path = await readFile(join(directory, 'path.txt'), 'utf8').catch(() => {
    throw new Error('Install the matching Electron runtime or set REZICS_TEST_ELECTRON to its executable.');
  });
  return join(directory, 'dist', path.trim());
}

export function desktopEnvironment(home: string, origin: string) {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (
      value &&
      /^(path|pathext|systemroot|windir|comspec|systemdrive|lang|display|wayland_display|xdg_runtime_dir)$/iu.test(name)
    ) {
      env[name] = value;
    }
  }
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    XDG_CONFIG_HOME: home,
    XDG_CACHE_HOME: home,
    TMP: home,
    TMPDIR: home,
    TEMP: home,
    REZICS_LAUNCHER_TEST_HEADLESS: '1',
    REZICS_WEB_URL: origin,
    REZICS_CATALOG_URL: origin,
    REZICS_AUTH_URL: origin,
  };
}

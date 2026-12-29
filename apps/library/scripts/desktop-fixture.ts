import type { ElectronApplication, Page } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function openGamesWorkspace(page: Page) {
  await page.getByRole('button', { name: 'Switch workspace', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Games', exact: true }).click();
}

export async function captureWindow(app: ElectronApplication, page: Page, file: string) {
  const window = await app.browserWindow(page);
  const image = await window.evaluate(async (win) => {
    const snapshot = await win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true });
    return snapshot.toPNG().toString('base64');
  });
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length < 1000) throw new Error('Electron did not capture the renderer.');
  await writeFile(file, bytes);
}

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
    // Chromium creates its singleton socket under TMPDIR. Deep linked
    // checkouts can exceed the Unix socket limit before the first window.
    TMPDIR:
      process.platform !== 'win32' && process.env.REZICS_TEST_TMPDIR ? resolve(process.env.REZICS_TEST_TMPDIR) : home,
    TEMP: home,
    REZICS_LAUNCHER_TEST_HEADLESS: '1',
    REZICS_WEB_URL: origin,
    REZICS_CATALOG_URL: origin,
    REZICS_AUTH_URL: origin,
  };
}

export async function resize(
  app: ElectronApplication,
  page: Page,
  theme: 'light' | 'dark',
  width: number,
  height: number,
) {
  const window = await app.browserWindow(page);
  await window.evaluate((win, [w, h]) => win.setContentSize(w, h), [width, height]);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await page.waitForFunction(
    ({ width, height, theme }) =>
      Math.abs(innerWidth - width) <= 2 &&
      Math.abs(innerHeight - height) <= 2 &&
      getComputedStyle(document.documentElement).colorScheme === theme,
    { width, height, theme },
  );
}

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { _electron as electron, type ElectronApplication } from 'playwright';
import { desktopBinary, desktopEnvironment, openGamesWorkspace } from './desktop-fixture.ts';
import { serveLauncher } from './live.ts';

const root = resolve(import.meta.dirname, '..');
assert.equal(JSON.parse(await readFile(resolve(root, '.temp/app/debug-check.json'), 'utf8')).debug, true);
const executablePath = await desktopBinary();
const styles = '/src/renderer/styles.css';
const extensions = '/src/renderer/workbench-extensions.tsx';
let changed = false;
const live = await serveLauncher([
  {
    name: 'launcher-live-edit-fixture',
    enforce: 'pre',
    transform(code, id) {
      if (!changed) return;
      if (id.endsWith(styles)) return code + '\n:root { --live-check: applied; }';
      if (id.endsWith(extensions)) return code.replace('>Launcher extensions<', '>Refreshed extensions<');
    },
  },
]);
const profile = await mkdtemp(resolve(root, '.temp/check-live-'));
let application: ElectronApplication | undefined;
try {
  const [port] = live.env.REZICS_LAUNCHER_VITE.split(':');
  assert.equal(
    (await fetch('http://127.0.0.1:' + port + '/')).status,
    404,
    'Unrelated HTTP clients cannot read the renderer.',
  );
  application = await electron.launch({
    executablePath,
    args: ['--user-data-dir=' + resolve(profile, 'profile'), root],
    env: { ...desktopEnvironment(profile, 'http://127.0.0.1:1'), ...live.env },
    timeout: 30_000,
  });
  const page = await application.firstWindow({ timeout: 20_000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 300)));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(message.text().slice(0, 300));
  });
  await page.getByRole('button', { name: 'Offline mode' }).click({ timeout: 25_000 });
  await openGamesWorkspace(page);
  await page.getByText('Your local library is empty').waitFor({ timeout: 10_000 });
  assert.equal(page.url(), 'rezics-launcher://app/');
  assert.equal(await page.evaluate(() => typeof window.launcher?.listInstances), 'function');
  assert.equal(await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require), 'undefined');
  assert.equal(
    await page.evaluate(() => typeof (window as unknown as { $RefreshReg$?: unknown }).$RefreshReg$),
    'function',
  );
  await page.getByRole('button', { name: 'Extensions', exact: true }).click();
  await page.getByRole('heading', { name: 'Launcher extensions' }).waitFor();
  const url = page.getByLabel('GitHub repository or release URL');
  const draft = 'https://github.com/example/unfinished';
  await url.fill(draft);
  await page.evaluate(() => {
    document.documentElement.dataset.stillMounted = 'yes';
  });
  changed = true;
  await live.refresh(styles);
  await page.waitForFunction(
    () => getComputedStyle(document.documentElement).getPropertyValue('--live-check').trim() === 'applied',
    undefined,
    { timeout: 10_000 },
  );
  await live.refresh(extensions);
  await page.getByRole('heading', { name: 'Refreshed extensions' }).waitFor({ timeout: 10_000 });
  assert.equal(await url.inputValue(), draft);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.stillMounted), 'yes');
  assert.deepEqual(errors, []);
  console.log(
    'Live renderer OK. Isolated profile, React state across edits, CSS hot update, app origin, preload and HTTP boundary verified.',
  );
} finally {
  await application?.close().catch(() => {});
  await live.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

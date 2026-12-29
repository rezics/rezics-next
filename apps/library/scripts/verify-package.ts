import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { _electron } from 'playwright';
import { desktopEnvironment, openGamesWorkspace } from './desktop-fixture.ts';

const root = resolve(import.meta.dirname, '..');
const directory = join(root, '.temp/installers/win-unpacked');
const executablePath = join(directory, 'REZICS Library.exe');
const base = join(root, '.temp/desktop-checks');
for (const file of [
  executablePath,
  join(directory, 'rezics-library-host.exe'),
  join(directory, 'resources/rezics-overlay.exe'),
  join(directory, 'resources/app.asar'),
])
  await access(file);
await mkdir(base, { recursive: true });
const output = await mkdtemp(join(base, 'run-'));
const home = join(output, 'home');
const profile = join(home, 'profile');
await mkdir(profile, { recursive: true });
const env: Record<string, string> = desktopEnvironment(home, 'http://127.0.0.1:1');
// Exercise the real release entrypoint. The hidden test mode belongs exclusively to debug builds.
delete env.REZICS_LIBRARY_TEST_HEADLESS;
const requests: string[] = [];
const errors: string[] = [];
const views: string[] = [];
let sealedProbe = '';
async function boot(first: boolean) {
  const application = await _electron.launch({
    executablePath,
    cwd: directory,
    env,
    chromiumSandbox: true,
    acceptDownloads: false,
    timeout: 25_000,
    artifactsDir: join(home, 'artifacts'),
    args: [
      '--user-data-dir=' + profile,
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
  });
  try {
    console.log('Checking packaged profile', basename(output), first ? 'first start' : 'restart');
    const context = application.context();
    context.setDefaultTimeout(10_000);
    await context.route(/^https?:\/\//u, (route) => {
      requests.push(new URL(route.request().url()).origin);
      return route.abort();
    });
    const state = await application.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      name: app.getName(),
      profile: app.getPath('userData'),
      archive: app.getAppPath(),
    }));
    assert.equal(state.packaged, true);
    assert.equal(state.name, 'REZICS Library');
    assert.equal(basename(state.archive), 'app.asar');
    assert.equal(relative(await realpath(profile), await realpath(state.profile)), '');
    console.log('Verified app.asar and disposable profile');
    const page = await application.firstWindow({ timeout: 10_000 });
    console.log('Attached to packaged window');
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: join(output, name + '.png'), timeout: 8_000 });
      views.push(name);
    };
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    if (first) {
      await button('Offline mode').waitFor();
      await page.getByText('No connection. You can still use your local library.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button').count(), 2);
      assert.equal(await button('Sign in to REZICS').isDisabled(), true);
      assert.equal(await page.getByText(/mock account/i).count(), 0);
      await capture('first-launch');
      await context.setOffline(false);
      await page.getByText('Choose permissions, then approve this device in your browser.', { exact: true }).waitFor();
      assert.equal(await button('Sign in to REZICS').isEnabled(), true);
      await context.setOffline(true);
      await page.getByText('No connection. You can still use your local library.', { exact: true }).waitFor();
      await button('Offline mode').click();
      await openGamesWorkspace(page);
    }
    await button('Minecraft collection, 0 games').waitFor();
    await button('Visual novels collection, 0 games').waitFor();
    assert.equal(await button('New instance').count(), 0);
    await capture(first ? 'offline-library' : 'restarted');
    if (first) {
      // Packaged Electron must reach its sibling worker even without a development runtime or network.
      const id = await page.evaluate(
        async () => (await window.library.previewMarketplaceExample('example.starlight-loader')).manifest.id,
      );
      assert.equal(id, 'example.starlight-loader');
    } else {
      await button('Extensions').click();
      await page.getByText('Extension activity', { exact: true }).click();
      const history = page.getByRole('list', { name: 'Recent extension actions' });
      await history.getByText(/example\.starlight-loader/u).waitFor();
      await history.getByText('Completed', { exact: true }).waitFor();
      await button('Clear history').click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Clear history' }).click();
      await page.getByText('No extension activity yet.', { exact: true }).waitFor();
      await page
        .getByRole('navigation', { name: 'REZICS Library', exact: true })
        .getByRole('button', { name: 'Library', exact: true })
        .click();
    }
    // A synthetic value checks OS-backed encryption across two real processes. Never touch a player profile.
    if (first) {
      sealedProbe = await application.evaluate(async ({ safeStorage }) => {
        if (!(await safeStorage.isAsyncEncryptionAvailable())) return '';
        const input = 'disposable-library-probe';
        const sealed = await safeStorage.encryptStringAsync(input);
        if (sealed.includes(input)) throw new Error('Credential storage returned a readable probe.');
        return sealed.toString('base64');
      });
    } else if (sealedProbe) {
      const recovered = await application.evaluate(async ({ safeStorage }, value) => {
        const opened = await safeStorage.decryptStringAsync(Buffer.from(value, 'base64'));
        return opened.result === 'disposable-library-probe';
      }, sealedProbe);
      assert.equal(recovered, true);
    }
    if (!first) {
      await button('Minecraft collection, 0 games').click();
      await button('Add to Minecraft').click();
      await page.getByRole('menuitem', { name: 'Add existing instances', exact: true }).waitFor();
      await page.getByRole('menuitem', { name: 'New instance', exact: true }).waitFor();
      await capture('provider-menu');
    }
  } finally {
    console.log('Closing the temporary instance');
    await application.close();
  }
}
try {
  await boot(true);
  await boot(false);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  const result = {
    status: 'passed',
    packaged: true,
    restarts: 1,
    protectedStorage: sealedProbe ? 'round-trip' : 'unavailable',
    views,
    errors,
    requests,
  };
  await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result), output);
} finally {
  await rm(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
}

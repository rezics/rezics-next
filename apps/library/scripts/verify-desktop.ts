import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { captureWindow, desktopBinary, desktopEnvironment, openGamesWorkspace, resize } from './desktop-fixture.ts';
import { promisify } from 'node:util';
import { _electron, type ElectronApplication, type Page } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const workspace = resolve(root, '../..');
const bun = join(workspace, 'node_modules/.bin', process.platform === 'win32' ? 'bun.exe' : 'bun');
const exec = promisify(execFile);
const checkRoot = join(root, '.temp/desktop-checks');

async function verify(output: string, sandbox: string, executablePath: string, origin: string, requests: string[]) {
  const profile = join(sandbox, 'profile');
  const game = join(sandbox, 'game');
  const mods = join(game, 'Mods');
  const config = join(mods, 'loader.json');
  const initial = { enabled: ['beta.pak'], theme: 'blue' };
  const env = desktopEnvironment(sandbox, origin);
  await mkdir(profile);
  await mkdir(mods, { recursive: true });
  await writeFile(config, JSON.stringify(initial));
  for (const file of ['alpha.pak', 'beta.pak']) await writeFile(join(mods, file), 'Fixture data');
  const executable = join(game, 'Starlight.exe');
  const fixture = join(sandbox, 'game.mjs');
  await writeFile(
    fixture,
    `
    import { appendFile, readFile } from 'node:fs/promises';
    const { enabled } = JSON.parse(await readFile('Mods/loader.json', 'utf8'));
    await appendFile('starts.txt', enabled.join(',') + '\\n');
    await new Promise(resolve => setTimeout(resolve, 800));
  `,
  );
  await exec(
    bun,
    [
      'build',
      '--compile',
      '--no-compile-autoload-dotenv',
      '--no-compile-autoload-bunfig',
      ...(process.platform === 'win32' ? ['--windows-hide-console'] : []),
      fixture,
      '--outfile',
      executable,
    ],
    { cwd: sandbox, env, windowsHide: true, timeout: 60_000 },
  );
  const cli = async (command: string, argument?: unknown) => {
    const args = [join(root, 'scripts/host.ts'), '--data-dir', profile, command];
    if (typeof argument === 'string') args.push(argument);
    else if (argument !== undefined) {
      const input = join(sandbox, 'request.json');
      await writeFile(input, JSON.stringify(argument));
      args.push(input);
    }
    const result = await exec(bun, args, { cwd: root, env, windowsHide: true, timeout: 20_000 });
    return JSON.parse(result.stdout);
  };

  const launch = () =>
    _electron.launch({
      executablePath,
      cwd: root,
      env,
      chromiumSandbox: true,
      acceptDownloads: false,
      timeout: 25_000,
      artifactsDir: join(sandbox, 'artifacts'),
      args: [
        `--user-data-dir=${profile}`,
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
        '.',
      ],
    });
  let application = await launch();
  let context = application.context();
  const rendererErrors: string[] = [];
  const views: { view: string; width: number; height: number; theme: string; overflow: number }[] = [];
  let page: Page | undefined;
  let tracing = false;
  try {
    const info = await application.evaluate(({ app }) => ({
      userData: app.getPath('userData'),
      packaged: app.isPackaged,
      electron: process.versions.electron,
    }));
    assert.equal(relative(await realpath(profile), await realpath(info.userData)), '', 'Unexpected Electron profile.');
    assert.equal(info.packaged, false);
    const guard = () =>
      context.route(/^https?:\/\//u, (route) => {
        requests.push(new URL(route.request().url()).origin);
        return route.abort();
      });
    await guard();
    await context.tracing.start({ snapshots: true, screenshots: true });
    tracing = true;
    page = await application.firstWindow({ timeout: 15_000 });
    page.setDefaultTimeout(6000);
    page.on('pageerror', (error) => rendererErrors.push(error.message));
    const view = page;
    const button = (name: string) => view.getByRole('button', { name, exact: true });
    const text = (value: string) => view.getByText(value, { exact: true });
    const home = view
      .getByRole('navigation', { name: 'REZICS Library', exact: true })
      .getByRole('button', { name: 'Library', exact: true });
    const games = view.getByRole('list', { name: 'Installed games' });
    const items = view.getByRole('list', { name: 'Library items', exact: true });
    const starlight = items.getByRole('button', { name: /^Starlight\b/u });
    const control = view.getByRole('switch', { name: 'Start Overlay with games' });
    const hidden = async () => {
      const windows = await application.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => window.isVisible()),
      );
      assert.deepEqual(windows, [false], 'Only the hidden test window is expected.');
    };
    const capture = async (name: string) => {
      await hidden();
      const layout = await view.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
        const root = document.documentElement;
        return {
          width: innerWidth,
          height: innerHeight,
          theme: getComputedStyle(root).colorScheme,
          overflow: Math.max(
            ...[root, ...document.querySelectorAll('main, .launcher-top, .rail, .rail-games')].map(
              (el) => el.scrollWidth - el.clientWidth,
            ),
          ),
        };
      });
      await captureWindow(application, view, join(output, name + '.png'));
      assert.ok(layout.overflow <= 1, name + ' has horizontal overflow of ' + layout.overflow + 'px.');
      views.push({ view: name, ...layout });
    };

    await hidden();
    await text('Development build. Sign-in uses a mock account.').waitFor();
    assert.equal(view.url(), 'rezics-library://app/');
    assert.equal(await view.title(), 'REZICS Library');
    await resize(application, view, 'light', 680, 580);
    assert.equal(await view.getByRole('button').count(), 2);
    await button('Sign in to REZICS').waitFor();
    await button('Offline mode').waitFor();
    await capture('welcome');
    await shortcuts(application, view);
    await hidden();

    // A fresh profile starts with no network and keeps the local library across a full reload.
    await context.setOffline(true);
    await view.waitForFunction(() => !navigator.onLine);
    await button('Offline mode').click();
    await home.waitFor();
    assert.equal(await button('Switch workspace').getAttribute('aria-description'), 'All');
    await button('Find by').waitFor();
    await view.keyboard.press('Control+f');
    await view.locator('#library-search:focus').waitFor();
    await button('Add to library').click();
    await view.getByRole('menuitem', { name: 'New resource', exact: true }).click();
    const editor = view.getByRole('dialog', { name: 'New resource', exact: true });
    await editor.getByRole('textbox', { name: 'Name', exact: true }).fill('Starlight');
    await editor.getByRole('button', { name: 'Create resource', exact: true }).click();
    const detail = view.getByRole('article', { name: 'Resource details' });
    const project = detail.getByRole('heading', { name: 'Starlight', exact: true });
    await project.waitFor();
    await detail.getByRole('button', { name: 'Back', exact: true }).click();
    await starlight.waitFor();
    assert.equal(await items.getAttribute('data-layout'), 'grid');
    await capture('library-offline');
    await view.reload();
    await starlight.click();
    await project.waitFor();
    await detail.getByRole('button', { name: 'Back', exact: true }).click();
    await openGamesWorkspace(view);
    await button('Minecraft collection, 0 games').waitFor();
    await text('Offline mode').waitFor();
    assert.equal(await view.evaluate(() => navigator.onLine), false);
    assert.equal(await button('REZICS online').count(), 0);
    await capture('empty-offline');
    await context.setOffline(false);

    let instanceId = '';
    for (const name of ['Starlight', 'Aurora']) {
      const file = join(game, name + '.exe');
      if (file !== executable) await writeFile(file, 'Fixture data only. Never launch this file.');
      const instance = await cli('import-local-game', { name, executable: file });
      if (name === 'Starlight') instanceId = instance.id;
      await games.getByText(name, { exact: true }).waitFor();
    }
    // The project and installation share a title, but each keeps its own card.
    await button('Switch workspace').click();
    await view.getByRole('menuitem', { name: 'All', exact: true }).click();
    await starlight.nth(1).waitFor();
    assert.equal(await starlight.count(), 2);
    await items.locator('#installed-' + instanceId).waitFor();
    await openGamesWorkspace(view);
    await games.waitFor();
    await button('Sign in to REZICS').click();
    await text('Mock account').waitFor();
    await button('Expire session').click();
    await text('Mock session expired.').waitFor();
    await games.getByText('Starlight', { exact: true }).waitFor();

    await button('Extensions').click();
    await text('No Launcher extensions installed yet.').waitFor();
    const lightSwitch = await inspectSwitch(view, true);
    await control.click();
    await inspectSwitch(view, false);
    assert.equal((await cli('overlay-preferences')).enabled, false);
    await capture('extensions-light');

    // These are separate Host CLI processes. The current renderer must refresh through native IPC.
    for (const sample of ['starlight', 'starlight-loader', 'shelves']) {
      const manifest = join(workspace, 'examples/launcher/extensions', sample, 'manifest.json');
      const file = join(sandbox, sample + '.rezext');
      const packed = await cli('pack-extension', { manifest, file });
      const source = { kind: 'file', file };
      const review = await cli('preview-extension', { source });
      assert.equal(review.manifest.id, 'example.' + sample);
      assert.equal(review.source.sha256, packed.sha256);
      await cli('install-extension', { source, revision: review.revision });
      await button('Favorite ' + review.manifest.name).waitFor();
    }
    await resize(application, view, 'dark', 1120, 700);
    const darkSwitch = await inspectSwitch(view, false);
    await capture('extensions-dark');

    await home.click();
    const layout = view.getByRole('combobox', { name: 'Library layout' });
    await layout.click();
    await view.getByRole('option', { name: /Compact Z to A/ }).click();
    await games.and(view.locator('[data-layout="compact"]')).waitFor();
    assert.deepEqual(await games.locator('strong').allTextContents(), ['Starlight', 'Aurora']);
    await layout.click();
    await view.getByRole('option', { name: /Game shelves/ }).click();
    await games.getByRole('heading', { name: 'Local games' }).waitFor();
    await capture('game-shelves');
    await view.reload();
    await games.getByRole('heading', { name: 'Local games' }).waitFor();
    await games.getByText('Starlight', { exact: true }).click();
    await view.getByRole('tab', { name: 'Game extensions' }).click();
    await text('Explain Starlight mods').click();
    await view.getByLabel('Command input (optional)').fill('Desktop');
    await button('Run command').click();
    await text('Desktop uses .pak files in Mods and the enabled order in Mods/loader.json.').waitFor();
    await button('Manage mods with Starlight mods').click();
    await button('Enable alpha.pak').click();
    const review = view.getByRole('region', { name: 'Review mod changes' });
    await review.waitFor();
    assert.deepEqual(await review.getByRole('listitem').allTextContents(), ['beta.pak', 'alpha.pak']);
    const state = async () => JSON.parse(await readFile(config, 'utf8'));
    assert.deepEqual(await state(), initial);
    await capture('review-mods');
    await button('Apply changes').click();
    await button('Disable alpha.pak').waitFor();
    assert.deepEqual(await state(), { ...initial, enabled: ['beta.pak', 'alpha.pak'] });
    await button('Move alpha.pak up').click();
    await button('Apply changes').click();
    await button('Disable alpha.pak').waitFor();
    assert.deepEqual(await state(), { ...initial, enabled: ['alpha.pak', 'beta.pak'] });
    await button('Restore configuration').click();
    await button('Apply changes').click();
    await button('Disable alpha.pak').waitFor();
    assert.deepEqual(await state(), { ...initial, enabled: ['beta.pak', 'alpha.pak'] });
    await resize(application, view, 'light', 680, 580);
    await capture('game-extensions-light');
    const play = async (window: Page, count: number) => {
      await context.setOffline(true);
      await window.waitForFunction(() => !navigator.onLine);
      await window.getByRole('button', { name: 'Play', exact: true }).click({ timeout: 45_000 });
      const until = Date.now() + 15_000;
      for (;;) {
        const starts = await readFile(join(game, 'starts.txt'), 'utf8').catch(() => '');
        if (starts === 'beta.pak,alpha.pak\n'.repeat(count) && (await cli('game-status')).work === 'idle') break;
        if (Date.now() > until) throw new Error('Offline fixture did not finish with the reviewed load order.');
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      const report = await cli('launch-report', instanceId);
      assert.equal(report.state, 'exited');
      assert.equal(report.issue, null);
      assert.equal(report.exitCode, 0);
      assert.equal(report.signal, null);
      assert.equal(await application.evaluate(() => process.env.REZICS_LIBRARY_TEST_ONLINE_ATTEMPT), undefined);
      await hidden();
    };
    await play(view, 1);

    await button('Extensions').click();
    await inspectSwitch(view, false);
    await button('Start safe mode').click();
    await button('Exit safe mode').waitFor();
    await home.click();
    await games.waitFor();
    assert.equal(await layout.count(), 0);
    await hidden();
    assert.deepEqual(requests, [], 'The local journey unexpectedly contacted an online service.');
    assert.deepEqual([...rendererErrors], []);
    await context.tracing.stop();
    tracing = false;
    // A full host restart must keep the mode, game, loader state and offline launch path.
    await application.close();
    application = await launch();
    context = application.context();
    await guard();
    await context.tracing.start({ snapshots: true, screenshots: true });
    tracing = true;
    page = await application.firstWindow({ timeout: 15_000 });
    page.setDefaultTimeout(6000);
    page.on('pageerror', (error) => rendererErrors.push(error.message));
    await page.getByText('Offline mode', { exact: true }).waitFor();
    await page.getByRole('list', { name: 'Installed games' }).getByText('Starlight', { exact: true }).click();
    await play(page, 2);
    assert.deepEqual(requests, [], 'Offline restart attempted a network request.');
    assert.deepEqual(rendererErrors, []);
    await context.tracing.stop();
    tracing = false;
    const result = {
      status: 'passed',
      offlineLaunches: 2,
      restartedHost: true,
      electron: info.electron,
      lightSwitch,
      darkSwitch,
      views,
      requests,
      rendererErrors,
    };
    await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } catch (error) {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(output, 'failure.png'), fullPage: true, timeout: 5000 }).catch(() => {});
    }
    if (tracing) await context.tracing.stop({ path: join(output, 'trace.zip') }).catch(() => {});
    await writeFile(
      join(output, 'result.json'),
      JSON.stringify({ status: 'failed', views, requests, rendererErrors }, null, 2),
    );
    throw error;
  } finally {
    await application.close();
  }
}

async function shortcuts(app: ElectronApplication, page: Page) {
  const window = await app.browserWindow(page);
  assert.equal(await window.evaluate((win) => win.webContents.isDevToolsOpened()), false);
  // CDP key presses go straight to the renderer. Exercise Electron's shortcut listener without OS focus.
  await window.evaluate(async (win) => {
    const contents = win.webContents;
    for (const open of [true, false]) {
      let handled = false;
      contents.emit(
        'before-input-event',
        {
          preventDefault() {
            handled = true;
          },
        },
        {
          type: 'keyDown',
          key: open ? 'F12' : 'I',
          code: open ? 'F12' : 'KeyI',
          isAutoRepeat: false,
          alt: false,
          shift: !open,
          meta: !open && process.platform === 'darwin',
          control: !open && process.platform !== 'darwin',
        },
      );
      if (!handled) throw new Error('The main process did not handle the DevTools shortcut.');
      const until = Date.now() + 4000;
      while (contents.isDevToolsOpened() !== open) {
        if (Date.now() > until) throw new Error('Developer tools failed to ' + (open ? 'open' : 'close') + '.');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (win.isVisible()) throw new Error('The debug window became visible.');
    }
  });
}

async function inspectSwitch(page: Page, checked: boolean) {
  const control = page.getByRole('switch', { name: 'Start Overlay with games' });
  await control.and(page.locator(`[aria-checked="${checked}"]`)).waitFor();
  await control.scrollIntoViewIfNeeded();
  const dimensions = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const thumb = element.querySelector('[data-slot="switch-thumb"]')?.getBoundingClientRect();
    return { width: rect.width, height: rect.height, thumb: thumb?.width ?? 0 };
  });
  assert.ok(
    dimensions.width >= 24 && dimensions.height >= 14 && dimensions.thumb >= 10,
    'The Overlay switch or thumb has collapsed. ' + JSON.stringify(dimensions),
  );
  return dimensions;
}

try {
  assert.deepEqual(JSON.parse(await readFile(join(root, '.temp/app/debug-check.json'), 'utf8')), { debug: true });
  await access(join(root, '.temp/app/renderer/index.html'));
} catch (cause) {
  throw new Error('Build the full debug app with bun run build --debug before running desktop checks.', { cause });
}
const executablePath = await desktopBinary();
assert.ok(/^electron(?:\.exe)?$/iu.test(basename(executablePath)), 'Supply the Electron runtime executable.');
await mkdir(checkRoot, { recursive: true });
const output = await mkdtemp(join(checkRoot, 'run-'));
const sandbox = join(output, 'private');
await mkdir(sandbox);
const requests: string[] = [];
const local = createServer((_request, response) => {
  requests.push('loopback');
  response.writeHead(503).end();
});
console.log('Desktop check output', output);
try {
  await new Promise<void>((resolve, reject) => local.once('error', reject).listen(0, '127.0.0.1', resolve));
  const address = local.address();
  assert.ok(address && typeof address !== 'string');
  await verify(output, sandbox, executablePath, `http://127.0.0.1:${address.port}`, requests);
} finally {
  local.close();
  assert.equal(dirname(sandbox), output);
  await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

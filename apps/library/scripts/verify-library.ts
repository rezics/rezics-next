import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { _electron, type Page } from 'playwright';
import { captureWindow, desktopBinary, desktopEnvironment, openGamesWorkspace, resize } from './desktop-fixture.ts';

const root = resolve(import.meta.dirname, '..');
const base = join(root, '.temp/desktop-checks');
const titles = [
  'Aurora',
  'Beacon Island',
  'Copper Coast',
  'Driftwood',
  'Everglade',
  'Firelight',
  'Glass Harbor',
  'Harvest Valley',
  'Juniper',
  'Late Summer',
  'Northbound',
  'Paper Skies',
  'Starlight',
  'West of Eden',
];

async function fixtures(folder: string) {
  const steam = join(folder, 'steamapps');
  const extra = join(folder, 'other', 'steamapps');
  const prism = join(folder, 'Skylands');
  async function put(file: string, content: string) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content, { mode: 0o755 });
  }
  for (const [index, name] of titles.entries()) {
    const id = String(500 + index);
    await put(
      join(steam, 'appmanifest_' + id + '.acf'),
      '"AppState" { "StateFlags" "4" "appid" "' + id + '" "name" "' + name + '" "installdir" "' + name + '" }',
    );
    const executable = name.replaceAll(' ', '') + (process.platform === 'win32' ? '.exe' : '.x86_64');
    await put(join(steam, 'common', name, executable), 'inert test file');
  }
  for (const [id, name] of [
    ['830', 'Lighthouse'],
    ['831', 'Windward'],
  ] as const) {
    await put(
      join(extra, 'appmanifest_' + id + '.acf'),
      '"AppState" { "StateFlags" "4" "appid" "' + id + '" "name" "' + name + '" "installdir" "' + name + '" }',
    );
    await put(
      join(extra, 'common', name, name + (process.platform === 'win32' ? '.exe' : '.x86_64')),
      'inert test file',
    );
  }
  await put(
    join(prism, 'mmc-pack.json'),
    JSON.stringify({
      formatVersion: 1,
      components: [
        { uid: 'net.minecraft', version: '1.21.1' },
        { uid: 'net.fabricmc.fabric-loader', version: '0.16.14' },
      ],
    }),
  );
  await put(join(prism, '.minecraft/mods/water.jar'), 'opaque mod');
  await put(join(prism, '.minecraft/config/display.toml'), 'zoom = 100');
  await put(join(prism, '.minecraft/config/accounts.json'), '{"test":true}');
  await put(join(prism, '.minecraft/launcher_accounts.json'), '{"test":true}');
  return { steam, prism, extra };
}

async function verify(output: string, sandbox: string) {
  const profile = join(sandbox, 'profile');
  const { steam, prism, extra } = await fixtures(sandbox);
  const executablePath = await desktopBinary();
  assert.match(basename(executablePath), /^electron(?:\.exe)?$/iu);
  await mkdir(profile);
  const application = await _electron.launch({
    executablePath,
    cwd: root,
    env: desktopEnvironment(sandbox, 'http://127.0.0.1:1'),
    chromiumSandbox: true,
    acceptDownloads: false,
    timeout: 25_000,
    artifactsDir: join(sandbox, 'artifacts'),
    args: [
      '--user-data-dir=' + profile,
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '.',
    ],
  });
  const context = application.context();
  const requests: string[] = [];
  const errors: string[] = [];
  const views: string[] = [];
  let active: Page | undefined;
  try {
    // Only the system picker is supplied. The window still goes through the real preload, IPC and file review.
    const actual = await application.evaluate(
      ({ dialog, app }, paths) => {
        dialog.showOpenDialog = (async () => {
          const value = paths.shift();
          if (!value) throw new Error('Unexpected directory picker.');
          return { canceled: false, filePaths: [value] };
        }) as typeof dialog.showOpenDialog;
        return app.getPath('userData');
      },
      [prism, steam, steam, extra],
    );
    assert.equal(relative(await realpath(profile), await realpath(actual)), '');
    await context.route(/^https?:\/\//u, (route) => {
      requests.push(new URL(route.request().url()).origin);
      return route.abort();
    });
    await context.tracing.start({ snapshots: true, screenshots: true });
    const page = (active = await application.firstWindow());
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    const byButton = (name: string) =>
      (['Library', 'Collections', 'Extensions'].includes(name)
        ? page.getByRole('navigation', { name: 'REZICS Library', exact: true })
        : page
      ).getByRole('button', { name, exact: true });
    const click = (name: string) => byButton(name).click();
    const heading = (name: string) => page.getByRole('heading', { name, exact: true }).waitFor();
    const menu = (name: string) => page.getByRole('menuitem', { name, exact: true }).click();
    const check = (name: string | RegExp) => page.getByRole('checkbox', { name }).click();
    const games = page.getByRole('list', { name: 'Installed games' });
    const game = (name: string) => games.getByText(name, { exact: true });
    const dialog = page.getByRole('dialog');
    const submit = async (name: string) => {
      await page.locator('[name="collectionName"]').fill(name);
      await dialog.getByRole('button', { name: 'Create collection' }).click();
      await byButton('Open ' + name + ' collection').waitFor();
    };
    const capture = async (name: string) => {
      const windows = await application.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((win) => win.isVisible()),
      );
      assert.deepEqual(windows, [false]);
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      await captureWindow(application, page, join(output, name + '.png'));
      const overflow = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('.rail, main, .launcher-top, .rail-games, .library-dialog'),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.scrollWidth - e.clientWidth]),
      );
      assert.deepEqual(overflow, [], name + ' overflow: ' + JSON.stringify(overflow));
      views.push(name);
    };
    await resize(application, page, 'dark', 1320, 850);
    await byButton('Offline mode').waitFor();
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await click('Offline mode');
    await openGamesWorkspace(page);
    await byButton('Minecraft collection, 0 games').waitFor();
    assert.equal(await byButton('New instance').count(), 0);
    await click('Minecraft collection, 0 games');
    await click('Add to Minecraft');
    await page.getByRole('menuitem', { name: 'Add existing instances' }).waitFor();
    await capture('minecraft-add');
    await menu('New instance');
    await heading('Create Minecraft instance');
    await page.locator('input[name="name"]').fill('Survival');
    await capture('minecraft-create');
    await click('Create instance');
    await heading('Survival');
    await click('Open Minecraft collection');
    await click('Options for Survival');
    await menu('Remove from Minecraft');
    await heading('This collection is empty');
    await page.reload();
    await game('Survival').waitFor();
    await click('Open Minecraft collection');
    await heading('This collection is empty');
    await click('Add to Minecraft');
    await menu('Add existing instances');
    await check(/Survival/u);
    await click('Add selected (1)');
    await game('Survival').waitFor();

    await click('Add to Minecraft');
    await menu('Import instance folder');
    await click('Choose instance folder');
    await heading('Choose what to copy');
    await page.locator('input[name="name"]').fill('Skylands');
    await check('water.jar');
    await check('display.toml');
    assert.equal(await page.getByText('accounts.json').count(), 0);
    await capture('minecraft-import');
    await click('Import as new instance');
    await heading('Skylands');
    const installations = join(profile, 'instances');
    const instance = (await readdir(installations)).filter((id) => !id.startsWith('.'));
    const targets = await Promise.all(
      instance.map(async (id) => {
        const game = join(installations, id, 'game');
        return (await readdir(game).catch(() => [] as string[])).includes('mods') ? game : undefined;
      }),
    );
    const copy = targets.find(Boolean);
    assert.ok(copy);
    assert.deepEqual(await readdir(join(copy, 'mods')), ['water.jar.disabled']);
    assert.deepEqual(await readdir(join(copy, 'config')), ['display.toml']);
    assert.equal(await readFile(join(prism, '.minecraft/mods/water.jar'), 'utf8'), 'opaque mod');
    assert.ok(!(await readdir(copy)).includes('launcher_accounts.json'));
    await click('Library');
    await click('Import a game');
    await click('Scan a folder');
    await click('Choose steamapps');
    await heading('Choose games');
    const candidates = page.locator('main').getByRole('checkbox');
    let selected = 0;
    while (true) {
      for (const candidate of await candidates.all()) {
        await candidate.click();
        selected++;
      }
      if (await byButton('Next').isDisabled()) break;
      await click('Next');
    }
    assert.equal(selected, titles.length);
    await click('Review selection (' + titles.length + ')');
    await heading('Confirm games');
    await page.locator('main').evaluate((main) => main.scrollTo(0, 0));
    await capture('steam-import');
    await click('Add to library (' + titles.length + ')');
    await byButton('Done').waitFor({ timeout: 30_000 });
    await click('Scan another folder');
    await click('Choose steamapps');
    await heading('Choose games');
    let duplicates = 0;
    while (true) {
      for (const candidate of await candidates.all()) assert.ok(await candidate.isDisabled());
      duplicates += await page.getByText(/Already in your library/u).count();
      if (await byButton('Next').isDisabled()) break;
      await click('Next');
    }
    assert.equal(duplicates, titles.length);
    await click('Library');
    await game('Aurora').click();
    await click('Edit settings');
    await page.locator('input[name="name"]').fill('Aurora II');
    await page.locator('textarea[name="launchArguments"]').fill('--profile\nPlayer One');
    await capture('game-settings');
    await click('Save settings');
    await page.getByText('Settings saved.').waitFor();
    await heading('Aurora II');

    await click('Collections');
    await click('Create collection');
    await submit('Weekend');
    await click('Add to Weekend');
    await menu('Add existing instances');
    for (const name of ['Aurora II', 'Survival', 'Glass Harbor', 'Starlight']) await check(name);
    await click('Add selected (4)');
    await game('Survival').waitFor();
    await click('Favorite Aurora II');
    await byButton('Unfavorite Aurora II').waitFor();
    await click('Favorite Starlight');
    await byButton('Unfavorite Starlight').waitFor();
    await click('Collection options');
    await menu('Rename collection');
    await page.locator('[name="collectionName"]').fill('Old draft');
    // An independent write while the player is editing must invalidate both the draft and any retry.
    await page.evaluate(async () => {
      const library = await window.library.readGameLibrary();
      const item = library.collections.find((group) => group.title === 'Weekend');
      if (!item) throw new Error('Missing test collection.');
      await window.library.editGameLibrary({
        action: 'rename',
        id: item.id,
        title: 'Weekend away',
        revision: library.revision,
      });
    });
    const staleWarning = page.getByText('Your library changed. Reopen this dialog to review the latest details.', {
      exact: true,
    });
    if (!(await staleWarning.isVisible())) await click('Save changes');
    await staleWarning.waitFor();
    assert.equal(await byButton('Save changes').isDisabled(), true);
    await page.locator('[name="collectionName"]').press('Enter');
    assert.equal(
      await page.evaluate(async () => (await window.library.readGameLibrary()).collections[0]?.title),
      'Weekend away',
    );
    await click('Cancel');
    await byButton('Add to Weekend away').waitFor();
    await click('Collection options');
    await menu('Rename collection');
    assert.equal(await page.locator('[name="collectionName"]').inputValue(), 'Weekend away');
    await page.locator('[name="collectionName"]').fill('Cozy weekend');
    await click('Save changes');
    await byButton('Add to Cozy weekend').waitFor();
    await click('Library');
    await capture('library');
    await click('Game types and grouping');
    await page.getByRole('radio', { name: 'Game type', exact: true }).click();
    await capture('library-grouping');
    await page.keyboard.press('Escape');
    await click('Game types and grouping');
    await page.getByRole('radio', { name: 'Collection', exact: true }).click();
    await page.keyboard.press('Escape');
    await click('Game filters');
    await check('Needs installation');
    await capture('library-filters');
    await click('Save dynamic collection');
    await submit('Ready to install');
    assert.equal(await games.locator('.game-tile').count(), 2);
    await click('Collections');
    await capture('collections');
    await click('Library');
    await page.keyboard.press('Control+f');
    await page.locator('#library-search:focus').waitFor();
    await page.keyboard.type('Aurora');
    assert.equal(await page.locator('#library-search').inputValue(), 'Aurora');
    await page.waitForFunction(() => document.querySelectorAll('.game-tile').length === 1);
    await game('Aurora II').click({ button: 'right' });
    await menu('Collections and cover');
    await dialog.getByLabel('Local cover image').setInputFiles(join(root, '.temp/app/library.png'));
    await byButton('Reset cover').waitFor();
    await click('Done');
    await page.reload();
    await games.locator('canvas.local-cover').waitFor();
    await game('Aurora II').click({ button: 'right' });
    await menu('Collections and cover');
    await click('Reset cover');
    await byButton('Choose cover').waitFor();
    await click('Done');
    await click('Open Cozy weekend collection');
    await game('Starlight').waitFor();
    await click('Open Ready to install collection');
    await game('Skylands').waitFor();
    assert.equal(await games.locator('.game-tile').count(), 2);

    await click('Extensions');
    await page.getByPlaceholder('Search extensions by name, game or publisher').fill('Starlight travel kit');
    await click('Review Starlight travel kit');
    await byButton('Install extension').waitFor();
    await capture('marketplace');
    await click('Install extension');
    await byButton('Open Starlight collection').waitFor();
    await click('Game support');
    await heading('Game support');
    await byButton('Browse Starlight').waitFor();
    await capture('installed-support');
    await click('Manage example.starlight-workspace');
    await click('Task Hub');
    await page.getByText('Before going offline', { exact: true }).waitFor();
    // Simulated connectivity only. The desktop and renderer continue denying every HTTP request.
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    await click('Sign in to REZICS');
    await click('REZICS online');
    await page.getByRole('combobox', { name: 'REZICS online view' }).click();
    await page.getByRole('option', { name: /Travel shelf/u }).click();
    const reminder = page.getByText(/Before travelling, check which games/u);
    await reminder.waitFor();
    await byButton('Open REZICS Library').waitFor();
    await capture('online-surface');
    await click('Restore default');
    await reminder.waitFor({ state: 'detached' });
    await click('Sign out');
    await byButton('REZICS online').waitFor({ state: 'detached' });
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await click('Open Starlight collection');
    // Game extensions declare the exact executable they support.
    if (process.platform === 'win32') {
      await game('Starlight').click();
      await page.getByRole('tab', { name: 'Saves', exact: true }).click();
      await page.getByRole('combobox', { name: 'Saves view' }).click();
      await page.getByRole('option', { name: /Travel checklist/u }).click();
      await page.getByText('Pin a known good backup before testing a new mod.').waitFor();
      await capture('plugin-surface');
    }
    await click('Extensions');
    await click('Disable Starlight travel kit');
    await byButton('Open Starlight collection').waitFor({ state: 'detached' });
    await click('Game support');
    await byButton('Browse Minecraft Java').waitFor();
    assert.equal(await byButton('Browse Starlight').count(), 0);
    await capture('disabled-support');
    await click('Task Hub');
    await page.getByText('No tasks yet.').waitFor();
    assert.equal(await page.getByText('Before going offline').count(), 0);
    await click('Extensions');
    const provider = page.locator('[id="provider-example.starlight"]');
    const loader = page.locator('[id="provider-example.starlight-loader"]');
    await page.getByPlaceholder('Search extensions by name, game or publisher').fill('Starlight Loader');
    await click('Review Starlight Loader');
    await page.getByText(/will wait for the required dependencies/u).waitFor();
    await click('Install extension');
    await loader.getByText('Blocked', { exact: true }).waitFor();
    assert.equal(await provider.count(), 0);
    await loader.scrollIntoViewIfNeeded();
    await capture('dependency-blocked');
    await click('Review included Starlight');
    await click('Install extension');
    await loader.getByText('Enabled', { exact: true }).waitFor();
    await provider.getByRole('button', { name: 'Disable Starlight', exact: true }).click();
    const warning = page.getByRole('alertdialog');
    await warning.getByText(/example\.starlight-loader/u).waitFor();
    await capture('dependency-review');
    await warning.getByRole('button', { name: 'Disable', exact: true }).click();
    await loader.getByText('Blocked', { exact: true }).waitFor();
    await page.reload();
    await click('Extensions');
    await loader.getByText('Blocked', { exact: true }).waitFor();
    await provider.getByRole('button', { name: 'Enable Starlight', exact: true }).click();
    await loader.getByText('Enabled', { exact: true }).waitFor();
    await page.keyboard.press('Control+Shift+P');
    const searchPalette = dialog.locator('input[name="paletteSearch"]');
    await searchPalette.fill('Starlight');
    await dialog
      .getByRole('option', { name: /Starlight.*Game/i })
      .first()
      .click();
    await heading('Starlight');
    await capture('game-detail');
    if (process.platform === 'win32') {
      await click('Command palette');
      await searchPalette.fill('> Explain Starlight mods');
      await dialog.getByText('Explain Starlight mods', { exact: true }).waitFor();
      await capture('command-palette');
      await searchPalette.press('Enter');
      await dialog.locator('[name="paletteArgument"]').fill('Journey');
      assert.equal(await dialog.locator('output').count(), 0);
      await dialog.getByRole('button', { name: 'Run command' }).click();
      await dialog.getByText(/Journey uses .pak files/u).waitFor();
      await capture('command-result');
      await page.keyboard.press('Escape');
      await searchPalette.waitFor();
      assert.equal(await searchPalette.inputValue(), '> Explain Starlight mods');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }
    await click('Settings');
    await page.getByRole('radio', { name: 'Light', exact: true }).click();
    await page.getByRole('radio', { name: 'Large', exact: true }).click();
    await page.getByRole('switch', { name: 'Reduce cover motion' }).click();
    await page.reload();
    await page.locator('html.light[data-cover-size="large"][data-reduce-motion]').waitFor({ state: 'attached' });
    await game('Starlight').waitFor();
    await capture('library-light');
    await click('Settings');
    await page.getByRole('radio', { name: 'System', exact: true }).click();
    await page.getByRole('radio', { name: 'Standard', exact: true }).click();
    await page.getByRole('switch', { name: 'Reduce cover motion' }).click();
    await click('Library');
    await game('Starlight').waitFor();
    assert.equal(await games.locator('.game-tile').count(), titles.length + 2);
    await resize(application, page, 'light', 680, 580);
    await capture('compact');
    await click('Open Cozy weekend collection');
    await click('Collection options');
    await menu('Delete collection');
    await dialog.getByRole('button', { name: 'Delete collection' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await byButton('Open Cozy weekend collection').waitFor({ state: 'detached' });
    await game('Survival').waitFor();
    assert.equal(await games.locator('.game-tile').count(), titles.length + 2);
    await resize(application, page, 'dark', 1120, 720);
    await click('Collections');
    await click('Create collection');
    await submit('Coastline');
    await click('Add to Coastline');
    await menu('Import a game');
    await click('Scan a folder');
    await click('Choose steamapps');
    await heading('Choose games');
    await page
      .locator('main')
      .getByRole('checkbox', { name: /Lighthouse/u })
      .click();
    await click('Review selection (1)');
    await click('Add to library (1)');
    await click('Done');
    await byButton('Add to Coastline').waitFor();
    await game('Lighthouse').waitFor();
    assert.equal(await games.locator('.game-tile').count(), 1);
    await page.reload();
    await game('Lighthouse').waitFor();
    assert.equal(await game('Windward').count(), 0);
    assert.equal(await games.locator('.game-tile').count(), titles.length + 3);
    await click('Open Coastline collection');
    await game('Lighthouse').waitFor();
    assert.equal(await games.locator('.game-tile').count(), 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    assert.equal(await application.evaluate(() => process.env.REZICS_LIBRARY_TEST_ONLINE_ATTEMPT), undefined);
    const result = { status: 'passed', views, requests, errors, installed: titles.length + 3 };
    await context.tracing.stop();
    await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } catch (error) {
    if (active && !active.isClosed()) {
      await captureWindow(application, active, join(output, 'failure.png')).catch(() => {});
      console.error(
        (
          await active
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(-1200),
      );
    }
    await context.tracing.stop({ path: join(output, 'trace.zip') }).catch(() => {});
    throw error;
  } finally {
    await application.close();
  }
}

assert.deepEqual(JSON.parse(await readFile(join(root, '.temp/app/debug-check.json'), 'utf8')), { debug: true });
await mkdir(base, { recursive: true });
const output = await mkdtemp(join(base, 'run-'));
const sandbox = join(output, 'private');
await mkdir(sandbox);
console.log('Library check output', output);
try {
  await verify(output, sandbox);
} finally {
  assert.equal(dirname(sandbox), output);
  await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

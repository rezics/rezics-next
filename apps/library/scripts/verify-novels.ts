import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { _electron, type Page } from 'playwright';
import { captureWindow, desktopBinary, desktopEnvironment, openGamesWorkspace, resize } from './desktop-fixture.ts';

const root = resolve(import.meta.dirname, '..');
const base = join(root, '.temp/desktop-checks');
const first = 'Lantern Crossing';
const second = 'Tidal Letters';
const shelf = 'Now reading';
const note = 'Synthetic private marker 9284';
const route = 'Harbor ending';
const catalog = {
  title: 'Lantern Crossing Deluxe',
  originalTitle: '灯りの交差点',
  developer: 'North Ferry',
  released: '2024-02-29',
  vndbId: 'v17',
  developerIds: 'p8, p9',
};

async function fixtures(sandbox: string) {
  const folder = join(sandbox, 'novels');
  const save = join(folder, first, 'game', 'saves', '1-1-LT1.save');
  const windows = process.platform === 'win32';
  async function put(file: string, data: string, mode = 0o644) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data, { mode });
  }
  // The binaries are inert. Only static metadata inspection and preset review run.
  await put(join(folder, first, windows ? 'Lantern.exe' : 'Lantern.sh'), 'fixture', 0o755);
  await put(
    join(folder, first, 'Lantern.py'),
    'def path_to_gamedir(base, name):\n    return base\nrenpy.bootstrap.bootstrap(".")\n',
  );
  await put(
    join(folder, first, 'game', 'options.rpy'),
    'define config.name = "' + first + '"\ndefine config.version = "1.0"\n',
  );
  await put(save, 'chapter one');
  const game = join(folder, second);
  await put(join(game, windows ? 'nw.exe' : 'nw'), 'fixture', 0o755);
  await put(join(game, 'package.json'), JSON.stringify({ name: 'tidal', main: 'index.html' }));
  await put(join(game, 'index.html'), '<title>Fixture</title>');
  await put(join(game, 'tyrano', 'plugins', 'kag', 'kag.js'), '// fixture');
  await put(
    join(game, 'data', 'system', 'Config.tjs'),
    [
      ';global.config_version = "6.00";',
      ';projectID = tidal;',
      ';System.title = "' + second + '";',
      ';game_version = 1.25;',
      ';configSave = file',
    ].join('\r\n'),
  );
  return { folder, save };
}

async function verify(output: string, sandbox: string) {
  const profile = join(sandbox, 'profile');
  const exported = join(sandbox, 'journal.json');
  const { folder, save } = await fixtures(sandbox);
  const alternate = process.platform === 'win32' ? undefined : join(folder, first, 'Lantern');
  const executablePath = await desktopBinary();
  assert.match(basename(executablePath), /^electron(?:\.exe)?$/iu);
  await mkdir(profile);
  const app = await _electron.launch({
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
  const context = app.context();
  const requests: string[] = [];
  const errors: string[] = [];
  const views: string[] = [];
  let active: Page | undefined;
  try {
    context.on('weberror', (event) => errors.push(event.error().message));
    context.on('request', (request) => {
      const url = new URL(request.url());
      if (url.protocol === 'https:' || url.protocol === 'http:') requests.push(url.origin);
    });
    await context.route(/^https?:\/\//u, (route) => route.abort());
    const actual = await app.evaluate(
      ({ dialog, app }, paths) => {
        dialog.showOpenDialog = (async () => {
          const path = paths.open.shift();
          if (!path) throw new Error('Unexpected open picker.');
          return { canceled: false, filePaths: [path] };
        }) as typeof dialog.showOpenDialog;
        dialog.showSaveDialog = (async () => {
          const filePath = paths.save.shift();
          if (!filePath) throw new Error('Unexpected save picker.');
          return { canceled: false, filePath };
        }) as typeof dialog.showSaveDialog;
        return app.getPath('userData');
      },
      { open: alternate ? [folder, folder, alternate] : [folder, folder], save: [exported] },
    );
    assert.equal(relative(await realpath(profile), await realpath(actual)), '');
    await context.tracing.start({ snapshots: true, screenshots: true });
    const page = (active = await app.firstWindow());
    page.setDefaultTimeout(8_000);
    const main = page.locator('main');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const click = (name: string) => button(name).click();
    const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click();
    const heading = (name: string) => main.getByRole('heading', { name, exact: true }).waitFor();
    const text = (name: string) => main.getByText(name, { exact: true }).waitFor();
    const menu = (name: string) => page.getByRole('menuitem', { name, exact: true }).click();
    const collection = (name: string) => click('Open ' + name + ' collection');
    const games = main.getByRole('list', { name: 'Installed games' });
    const game = (name: string) => games.getByText(name, { exact: true });
    const open = async (name: string) => {
      await game(name).click();
      await heading(name);
    };
    const field = (name: string) => main.locator('[name="' + name + '"]');
    const rating = main.getByRole('combobox', { name: 'My rating' });
    const progress = main.getByRole('group', { name: 'Reading progress' });
    const checkpoint = async (name: string) => {
      assert.deepEqual(
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((win) => win.isVisible())),
        [false],
      );
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      });
      await captureWindow(app, page, join(output, name + '.png'));
      const overflow = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('.rail, main, .launcher-top, .rail-games, .library-dialog, [role="tabpanel"]'),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.scrollWidth - e.clientWidth]),
      );
      assert.deepEqual(overflow, [], name + ' overflow: ' + JSON.stringify(overflow));
      views.push(name);
    };
    const checkCatalog = async (saved: boolean) => {
      await tab('Catalog');
      await field('title').waitFor();
      assert.equal(await button('Search VNDB').count(), 0);
      for (const [key, value] of Object.entries(catalog))
        assert.equal(await field(key).inputValue(), saved ? value : '', key);
    };
    const checkJournal = async () => {
      await tab('Reading journal');
      await button('Reveal notes').waitFor();
      assert.equal(await button('Reading').getAttribute('aria-pressed'), 'true');
      assert.equal(await rating.innerText(), '9 / 10');
      assert.equal(await field('route-1').inputValue(), route);
      await text('1 of 2 complete');
      assert.equal(await field('journal-notes').count(), 0);
      await click('Reveal notes');
      assert.equal(await field('journal-notes').inputValue(), note);
      await click('Hide notes');
    };
    const onlyFirst = async () => {
      await game(first).waitFor();
      await game(second).waitFor({ state: 'detached' });
      assert.equal(await games.locator('.game-tile').count(), 1);
      assert.equal(await game(second).count(), 0);
    };

    await resize(app, page, 'dark', 1320, 850);
    await button('Offline mode').waitFor();
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await click('Offline mode');
    await openGamesWorkspace(page);
    await heading('Your local library is empty');
    await click('Visual novels collection, 0 games');
    await click('Add to Visual novels');
    await menu('Scan a visual novel folder');
    await heading('Import visual novels');
    await click('Choose folder');
    await button('Import selected (2)').waitFor();
    const scan = main.getByRole('list', { name: 'Discovered game folders' });
    await scan.getByText('Ren’Py', { exact: true }).waitFor();
    await scan.getByText('TyranoScript', { exact: true }).waitFor();
    for (const title of [first, second])
      assert.equal(await scan.getByRole('checkbox', { name: 'Import ' + title }).isChecked(), true);
    await checkpoint('novels-scan');
    await click('Import selected (2)');
    await text('2 games imported');
    await click('Back to Installed');
    await game(second).waitFor();
    await collection('Visual novels');
    await progress.getByRole('button', { name: 'Plan to read 2' }).waitFor();
    // Detaching keeps the installation. A repeat scan can add it back only after explicit selection.
    await click('Options for ' + first);
    await menu('Remove from Visual novels');
    await game(first).waitFor({ state: 'detached' });
    await click('Add to Visual novels');
    await menu('Scan a visual novel folder');
    await click('Choose folder');
    const detached = scan.getByRole('checkbox', { name: 'Add ' + first + ' to Visual novels', exact: true });
    await detached.waitFor();
    assert.equal(await detached.isChecked(), false);
    assert.equal(await scan.getByRole('checkbox').count(), 1);
    await detached.click();
    await click('Import selected (1)');
    await click('Back to Installed');
    await game(first).waitFor();
    assert.equal(await games.locator('.game-tile').count(), 2);
    await open(first);
    await text('Ren’Py detected');
    await tab('Reading journal');
    await click('Reading');
    await rating.click();
    await page.getByRole('option', { name: '9 / 10', exact: true }).click();
    await click('Add route');
    await field('route-1').fill(route);
    await main.getByRole('checkbox', { name: 'Complete ' + route }).click();
    await click('Add route');
    await field('route-2').fill('Hilltop ending');
    await click('Add notes');
    await field('journal-notes').fill(note);
    await click('Save journal');
    await text('Journal saved.');
    assert.equal(await field('journal-notes').count(), 0);
    const summaries = await readFile(join(profile, 'instances', '.visual-novel-journals.json'), 'utf8');
    assert.ok(!summaries.includes(note) && !summaries.includes(route));
    await click('Export journal');
    await text('Exported without private notes.');
    const transfer = await readFile(exported, 'utf8');
    assert.ok(!transfer.includes(note));
    assert.deepEqual(JSON.parse(transfer).draft, {
      status: 'reading',
      rating: 9,
      notes: null,
      routes: [
        { name: route, completed: true },
        { name: 'Hilltop ending', completed: false },
      ],
    });
    await main.evaluate((e) => e.scrollTo(0, 0));
    await checkpoint('novels-journal');
    await checkCatalog(false);
    for (const [key, value] of Object.entries(catalog)) await field(key).fill(value);
    await click('Save catalog details');
    await text('Catalog details saved on this device.');
    await heading(first);
    await checkpoint('novels-catalog');
    await tab('Launch presets');
    await click('New preset');
    await field('presetName').fill('Windowed');
    await field('preset-language').fill('English');
    await field('preset-patch').fill('Harbor 1.4');
    const setup = 'Windowed · English · Patch Harbor 1.4';
    if (alternate) {
      // A discovered script cannot be a preset. Supply an inert native header in the same
      // installation after discovery, then use the real picker pathway for this choice.
      await writeFile(alternate, Buffer.from(process.platform === 'darwin' ? 'cffaedfe' : '7f454c46', 'hex'), {
        mode: 0o755,
      });
      await click('Choose alternate game executable');
      await main.getByText(alternate, { exact: true }).waitFor();
    }
    await field('presetArguments').fill('--windowed');
    await click('Review preset');
    await heading('Review launch preset');
    await heading(setup);
    await click('Save and use');
    await button('Switch to direct').waitFor();
    await button('Change setup · ' + setup).waitFor();
    assert.ok(!(await main.innerText()).includes('--windowed'));
    await checkpoint('novels-presets');
    await click('Switch to direct');
    await click('Use direct launch');
    await button('Select preset').waitFor();
    await tab('Saves');
    await field('label').fill('At the harbor');
    await click('Back up');
    await text('Backup created.');
    await writeFile(save, 'chapter two');
    await click('Preview restore');
    await heading('Restore destinations');
    await checkpoint('novels-restore');
    await click('Restore this backup');
    await text('Backup restored.');
    assert.equal(await readFile(save, 'utf8'), 'chapter one');

    await collection('Visual novels');
    await progress.getByRole('button', { name: 'Reading 1', exact: true }).waitFor();
    await progress.getByRole('button', { name: 'Continue ' + first }).waitFor();
    const card = games.locator('.game-tile').filter({ hasText: first });
    assert.match(await card.innerText(), /Reading.*1\/2 routes.*9\/10/su);
    assert.ok(!(await games.innerText()).includes(note));
    await checkpoint('novels-collection');
    await click('Library filters');
    await page.getByRole('checkbox', { name: 'Reading', exact: true }).click();
    await click('Save dynamic collection');
    const dialog = page.getByRole('dialog');
    await dialog.locator('[name="collectionName"]').fill(shelf);
    await dialog.getByRole('button', { name: 'Create collection' }).click();
    await button('Open ' + shelf + ' collection').waitFor();
    await onlyFirst();
    await page.reload();
    await game(second).waitFor();
    await collection(shelf);
    await onlyFirst();
    await open(first);
    await checkJournal();
    await checkCatalog(true);
    await tab('Launch presets');
    await button('Select preset').waitFor();
    await heading(setup);
    assert.equal(await button('Switch to direct').count(), 0);

    await collection('Visual novels');
    await open(second);
    await text('TyranoScript detected');
    await checkCatalog(false);
    await tab('Reading journal');
    await button('Add notes').waitFor();
    assert.equal(await button('Plan to read').getAttribute('aria-pressed'), 'true');
    assert.equal(await rating.innerText(), 'Unrated');
    assert.equal(await field('route-1').count(), 0);
    await click('Reading');
    await click('Save journal');
    await text('Journal saved.');
    await collection(shelf);
    await game(second).waitFor();
    assert.equal(await games.locator('.game-tile').count(), 2);
    await open(second);
    await tab('Reading journal');
    await click('Paused');
    await click('Save journal');
    await text('Journal saved.');
    await collection(shelf);
    await onlyFirst();
    await resize(app, page, 'light', 680, 580);
    await collection('Visual novels');
    await progress.getByRole('button', { name: 'Paused 1', exact: true }).waitFor();
    await checkpoint('novels-compact');
    await progress.getByRole('button', { name: 'Continue ' + first }).click();
    await heading(first);
    await tab('Reading journal');
    await button('Reveal notes').waitFor();
    await checkpoint('novels-journal-compact');
    await checkCatalog(true);
    await checkpoint('novels-catalog-compact');
    await resize(app, page, 'light', 1100, 790);
    await click('Archive instance');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Archive instance' }).click();
    await heading('Archived instances');
    await main.getByText(first, { exact: true }).waitFor();
    await collection(shelf);
    await heading('No matching games yet');
    await collection('Minecraft');
    await heading('This collection is empty');
    await click('Settings');
    await click('Archived instances');
    await click('Restore instance');
    await heading(first);
    await main.getByRole('button', { name: 'All games', exact: true }).click();
    await game(first).waitFor();
    await games.locator('button.game-card:focus').waitFor();
    assert.equal(await games.locator('button.game-card:focus').getAttribute('title'), first);
    await page.keyboard.press('Enter');
    await heading(first);
    await checkJournal();
    await checkCatalog(true);
    await collection(shelf);
    await onlyFirst();
    await checkpoint('novels-restored');
    assert.equal(await readFile(save, 'utf8'), 'chapter one');
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    assert.equal(await app.evaluate(() => process.env.REZICS_LAUNCHER_TEST_ONLINE_ATTEMPT), undefined);
    const result = { status: 'passed', views, requests, errors, engines: ['renpy', 'tyrano'] };
    await context.tracing.stop();
    await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } catch (error) {
    if (active && !active.isClosed()) {
      await captureWindow(app, active, join(output, 'failure.png')).catch(() => {});
      console.error(
        (
          await active
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(-1100),
      );
    }
    await context.tracing.stop({ path: join(output, 'trace.zip') }).catch(() => {});
    await writeFile(
      join(output, 'result.json'),
      JSON.stringify({ status: 'failed', views, requests, errors, failure: String(error) }, null, 2),
    );
    throw error;
  } finally {
    await app.close();
  }
}

assert.deepEqual(JSON.parse(await readFile(join(root, '.temp/app/debug-check.json'), 'utf8')), { debug: true });
await mkdir(base, { recursive: true });
const output = await mkdtemp(join(base, 'run-'));
const sandbox = join(output, 'private');
await mkdir(sandbox);
console.log('Visual novel check output', output);
try {
  await verify(output, sandbox);
} finally {
  assert.equal(dirname(sandbox), output);
  await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

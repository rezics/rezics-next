import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { _electron, type Page } from 'playwright';
import type { LocalInstance } from '../../../packages/launcher-core/src/instances.ts';
import { captureWindow, desktopBinary, desktopEnvironment, openGamesWorkspace, resize } from './desktop-fixture.ts';

const root = resolve(import.meta.dirname, '..');
const count = 937; // Leave a partial last page in both views.
const pageSize = 60;
const linkedEvery = 10;
const number = (index: number) => String(index).padStart(4, '0');
const title = (index: number) => 'Orbital Archive ' + number(index);
const id = (index: number) => 'game-00000000-0000-4000-8000-00000000' + number(index);
const positions = Array.from({ length: count }, (_, index) => index + 1);

// Only the on-disk input is synthetic. The desktop loads these registrations through the normal host.
export async function seedLibrary(sandbox: string) {
  const profile = join(sandbox, 'profile');
  const instances = join(profile, 'instances');
  const games = join(sandbox, 'games');
  await mkdir(profile);
  await mkdir(instances);
  await mkdir(games);
  async function seed(index: number) {
    const workingDirectory = join(games, number(index));
    const executable = join(workingDirectory, process.platform === 'win32' ? 'Orbit.exe' : 'Orbit');
    const record: LocalInstance = {
      id: id(index),
      name: title(index),
      kind: 'local',
      executable,
      workingDirectory,
      ...(index % linkedEvery === 0 && { subjectId: '10000000-0000-4000-8000-00000000' + number(index) }),
    };
    const directory = join(instances, record.id);
    await mkdir(workingDirectory);
    await mkdir(directory);
    await writeFile(executable, 'Inert scale fixture ' + number(index), { flag: 'wx', mode: 0o755 });
    await writeFile(join(directory, 'instance.json'), JSON.stringify(record), { flag: 'wx' });
  }
  for (let i = 0; i < count; i += 16) await Promise.all(positions.slice(i, i + 16).map(seed));
  return profile;
}

const rail = '.rail-games .rail-game';
const cards = '.library-grid .game-card';

async function rendered(page: Page) {
  return page.evaluate(
    ([left, main]) => ({
      rail: document.querySelectorAll(left!).length,
      main: document.querySelectorAll(main!).length,
      tiles: document.querySelectorAll('.game-tile').length,
      elements: document.getElementsByTagName('*').length,
    }),
    [rail, cards],
  );
}

async function titles(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('title')));
}

async function firstPage(page: Page, layout: 'grid' | 'list') {
  await page.getByRole('heading', { name: 'All games ' + count, exact: true }).waitFor();
  await page
    .locator('.library-grid[data-layout="' + layout + '"] .game-card')
    .first()
    .waitFor();
  await page.locator(rail).first().waitFor();
  const initial = await rendered(page);
  assert.equal(initial.rail, pageSize);
  assert.equal(initial.main, pageSize);
  assert.equal(initial.tiles, pageSize);
  assert.equal(await page.locator('.rail-home button span').first().textContent(), String(count));
  const expected = positions.slice(0, pageSize).map(title);
  assert.deepEqual(await titles(page, rail), expected);
  assert.deepEqual(await titles(page, cards), expected);
  return initial;
}

// Traverse the real progressive controls. Check the remaining count on every page and every title at the end.
async function expand(page: Page, area: 'rail' | 'list') {
  const selector = area === 'rail' ? rail : cards;
  const more = page.locator(area === 'rail' ? '.rail-games li > button:not(.rail-game)' : '.installed-games > button');
  let expansions = 0;
  for (let size = pageSize; size < count; size += pageSize) {
    const remaining = count - size;
    const label = (area === 'rail' ? 'Show more (' : 'Show more games (') + remaining + ')';
    assert.equal(await more.textContent(), label);
    await more.press('Enter');
    expansions++;
    const expected = Math.min(size + pageSize, count);
    await page
      .locator(selector)
      .nth(expected - 1)
      .waitFor({ state: 'attached' });
    assert.equal(await page.locator(selector).count(), expected);
  }
  assert.equal(await more.count(), 0);
  assert.deepEqual(await titles(page, selector), positions.map(title));
  return expansions;
}

async function verify(output: string, sandbox: string) {
  const timingsMs: Record<string, number> = {};
  const observations: Record<string, unknown> = {};
  let stage = 'fixtures';
  async function measure<T>(name: string, work: () => Promise<T>) {
    stage = name;
    const started = performance.now();
    try {
      return await work();
    } finally {
      timingsMs[name] = Math.round(performance.now() - started);
    }
  }
  const profile = await measure('seed', () => seedLibrary(sandbox));
  const executablePath = await desktopBinary();
  assert.match(basename(executablePath), /^electron(?:\.exe)?$/iu);
  const app = await measure('startElectron', () =>
    _electron.launch({
      executablePath,
      cwd: root,
      env: desktopEnvironment(sandbox, 'http://127.0.0.1:1'),
      chromiumSandbox: true,
      acceptDownloads: false,
      timeout: 60_000,
      artifactsDir: join(sandbox, 'artifacts'),
      args: [
        '--user-data-dir=' + profile,
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--host-resolver-rules=MAP * ~NOTFOUND',
        '.',
      ],
    }),
  );
  const requests: string[] = [];
  const errors: string[] = [];
  let active: Page | undefined;
  try {
    const context = app.context();
    context.on('weberror', (event) => errors.push(event.error().message));
    context.on('request', (request) => {
      const url = new URL(request.url());
      if (url.protocol === 'http:' || url.protocol === 'https:') requests.push(url.origin);
    });
    await context.route(/^https?:\/\//u, (route) => route.abort());
    const actual = await app.evaluate(({ app }) => app.getPath('userData'));
    assert.equal(relative(await realpath(profile), await realpath(actual)), '');
    const page = (active = await app.firstWindow());
    page.setDefaultTimeout(60_000);
    page.on('crash', () => errors.push('Renderer crashed.'));
    const main = page.locator('main');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const heading = (name: string) => main.getByRole('heading', { name, exact: true }).waitFor();
    const hidden = async () =>
      assert.deepEqual(
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((win) => win.isVisible())),
        [false],
      );
    const lastRail = page.locator(rail).and(page.getByTitle(title(count), { exact: true }));
    const lastCard = page.locator('#installed-' + id(count));
    const back = main.getByRole('button', { name: 'All games', exact: true });
    const lastDetails = async () => {
      await heading(title(count));
      await main.getByText('Launch files available', { exact: true }).waitFor();
      await main.getByText(join(sandbox, 'games', number(count)), { exact: true }).waitFor();
      assert.equal(await page.locator('.session').count(), 0);
    };

    await button('Offline mode').waitFor();
    assert.equal(page.url(), 'rezics-launcher://app/');
    await hidden();
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await resize(app, page, 'dark', 1320, 850);
    const initial = await measure('offlineToGrid', async () => {
      await button('Offline mode').click();
      await openGamesWorkspace(page);
      return firstPage(page, 'grid');
    });
    observations.initial = initial;
    await captureWindow(app, page, join(output, 'library-scale.png'));

    const linked = Math.floor(count / linkedEvery);
    await measure('filters', async () => {
      await button('Library filters').click();
      await page.getByRole('checkbox', { name: 'Linked to REZICS', exact: true }).click();
      await heading('All games ' + linked);
      await page.getByText(linked + ' matches', { exact: true }).waitFor();
      const matches = positions
        .filter((index) => index % linkedEvery === 0)
        .slice(0, pageSize)
        .map(title);
      assert.deepEqual(await titles(page, rail), matches);
      assert.deepEqual(await titles(page, cards), matches);
      await page.getByRole('checkbox', { name: 'Played', exact: true }).click();
      await heading('No games match');
      await page.getByText('0 matches', { exact: true }).waitFor();
      assert.equal(await page.locator(rail).count(), 0);
      assert.equal(await page.locator(cards).count(), 0);
      await page.keyboard.press('Escape');
      await main.getByRole('button', { name: 'Clear filters', exact: true }).click();
      await firstPage(page, 'grid');
    });

    const railExpansions = await measure('pageThroughRail', () => expand(page, 'rail'));
    observations.railExpansions = railExpansions;
    await lastRail.click();
    await lastDetails();
    assert.equal(await lastRail.getAttribute('aria-current'), 'page');
    const reloaded = await measure('reloadGrid', async () => {
      await page.reload();
      return firstPage(page, 'grid');
    });

    await measure('keyboardSearch', async () => {
      await page.keyboard.press('Control+f');
      await page.locator('#library-search:focus').waitFor();
      await page.keyboard.type(number(count));
      await heading('All games 1');
      assert.deepEqual(await titles(page, rail), [title(count)]);
      assert.deepEqual(await titles(page, cards), [title(count)]);
    });
    await measure('keyboardReopen', async () => {
      // Tab out of the search box through the filter and group controls to the matching game.
      for (let step = 0; step < 10; step++) {
        await page.keyboard.press('Tab');
        if (await lastRail.evaluate((node) => node === document.activeElement)) break;
      }
      assert.ok(await lastRail.evaluate((node) => node === document.activeElement), 'Tab must reach the last game.');
      await page.keyboard.press('Enter');
      await lastDetails();
      await back.click();
      await heading('All games 1');
      await lastCard.waitFor();
      await page.locator('#installed-' + id(count) + ':focus').waitFor();
      await page.keyboard.press('Enter');
      await lastDetails();
      await back.click();
      await main.getByRole('button', { name: 'Clear filters', exact: true }).click();
      await firstPage(page, 'grid');
    });

    await button('List view').click();
    await firstPage(page, 'list');
    await measure('paletteReopen', async () => {
      await page.keyboard.press('Control+Shift+P');
      const dialog = page.getByRole('dialog');
      const search = dialog.locator('input[name="paletteSearch"]');
      await search.fill(title(count));
      await dialog.getByRole('option', { name: new RegExp(title(count) + '.*Game', 'i') }).waitFor();
      await search.press('Enter');
      await lastDetails();
    });
    const restart = await measure('reloadList', async () => {
      await page.reload();
      return firstPage(page, 'list');
    });
    const listExpansions = await measure('pageThroughList', () => expand(page, 'list'));
    const expanded = await rendered(page);
    observations.listExpansions = listExpansions;
    observations.expanded = expanded;
    await measure('openLastFromList', async () => {
      await lastCard.click();
      await lastDetails();
    });
    await measure('returnToLastListCard', async () => {
      await back.click();
      await heading('All games ' + count);
      // The library remounts on Back. The selected game must survive beyond the first page.
      await lastCard.waitFor({ state: 'attached', timeout: 10000 });
      await page.locator('#installed-' + id(count) + ':focus').waitFor({ timeout: 10000 });
    });
    const returnToList = await lastCard.evaluate((node) => ({
      mounted: node.isConnected,
      focused: document.activeElement === node,
    }));
    assert.deepEqual(returnToList, { mounted: true, focused: true });
    assert.ok((await page.locator(cards).count()) <= pageSize, 'Back should render only the selected batch.');
    await lastCard.locator('svg, canvas').first().waitFor();
    const previous = main.getByRole('button', { name: 'Show previous games (900)', exact: true });
    await previous.click();
    assert.deepEqual(await titles(page, cards), positions.slice(840).map(title));
    await lastCard.focus();
    await page.keyboard.press('Enter');
    await lastDetails();
    await hidden();
    assert.equal(await app.evaluate(() => process.env.REZICS_LAUNCHER_TEST_ONLINE_ATTEMPT), undefined);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    const result = {
      status: 'passed',
      installed: count,
      linked,
      initial,
      reloaded,
      restart,
      railExpansions,
      listExpansions,
      expanded,
      returnToList,
      timingsMs,
      requests,
      errors,
    };
    await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } catch (error) {
    const failure = {
      status: 'failed',
      stage,
      installed: count,
      observations,
      timingsMs,
      requests,
      errors,
      current: active && !active.isClosed() ? await rendered(active).catch(() => undefined) : undefined,
    };
    console.error(JSON.stringify(failure));
    await writeFile(join(output, 'result.json'), JSON.stringify(failure, null, 2));
    if (active && !active.isClosed()) {
      await captureWindow(app, active, join(output, 'failure.png')).catch(() => {});
      console.error(
        (
          await active
            .locator('body')
            .innerText({ timeout: 3000 })
            .catch(() => '')
        ).slice(-850),
      );
    }
    throw error;
  } finally {
    await app.close();
  }
}

if (import.meta.main) {
  assert.deepEqual(JSON.parse(await readFile(join(root, '.temp/app/debug-check.json'), 'utf8')), { debug: true });
  const base = join(root, '.temp/desktop-checks');
  await mkdir(base, { recursive: true });
  const output = await mkdtemp(join(base, 'run-'));
  const sandbox = join(output, 'private');
  await mkdir(sandbox);
  console.log('Library scale output', output);
  try {
    await verify(output, sandbox);
  } finally {
    assert.equal(dirname(sandbox), output);
    await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

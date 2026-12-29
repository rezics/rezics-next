import type { Instance } from '@rezics/launcher-contract';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { _electron, type Page } from 'playwright';
import { captureWindow, desktopBinary, desktopEnvironment, openGamesWorkspace, resize } from './desktop-fixture.ts';

const root = resolve(import.meta.dirname, '..');
const base = join(root, '.temp/desktop-checks');
const { ZipFile } = createRequire(resolve(root, '../../packages/launcher-core/package.json'))('yazl');
const selected = 'Cedar Ridge';
const untouched = 'Coral Bay';
const custom = 'config/yes_steve_model/custom';
const defaultPlayer = 'Harbor';
const override = 'Cedar';

async function fixtures(folder: string) {
  await mkdir(folder);
  async function archive(name: string, entries: Record<string, string>) {
    const zip = new ZipFile();
    for (const [key, value] of Object.entries(entries)) zip.addBuffer(Buffer.from(value), key);
    zip.end();
    const path = join(folder, name);
    await pipeline(zip.outputStream, createWriteStream(path));
    return path;
  }
  const jar = await archive('costumes.jar', {
    'fabric.mod.json': JSON.stringify({
      schemaVersion: 1,
      id: 'yes_steve_model',
      version: '2.6.5',
      name: 'Yes Steve Model',
      depends: { fixture_api: '>=1.0' },
    }),
  });
  const model = join(folder, 'Snowfall.ysm');
  await writeFile(model, 'Synthetic inert model fixture');
  const resources = await archive('Twilight.zip', {
    'pack.mcmeta': JSON.stringify({ pack: { pack_format: 34, description: 'Twilight' } }),
    'assets/minecraft/lang/en_us.json': '{}',
  });
  const shaders = await archive('Sunrise.zip', { 'shaders/composite.fsh': 'Inert fixture' });
  return { jar, model, resources, shaders };
}

async function digest(path: string) {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

async function entries(path: string) {
  return readdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
}

async function installations(profile: string) {
  const instances = join(profile, 'instances');
  const records = new Map<string, { game: string; account?: string }>();
  for (const id of (await readdir(instances)).filter((name) => !name.startsWith('.'))) {
    const folder = join(instances, id);
    const data: Instance = JSON.parse(await readFile(join(folder, 'instance.json'), 'utf8'));
    assert.equal(data.id, id);
    assert.equal(data.kind, 'minecraft');
    assert.equal(data.minecraft?.loader, 'fabric');
    assert.equal(data.minecraft?.version, '1.21.1');
    assert.equal(data.minecraft?.fabricVersion, '0.16.14');
    assert.equal(data.minecraft?.prepared, false);
    assert.ok(!records.has(data.name));
    const account = data.minecraft.settings?.accountId;
    records.set(data.name, { game: join(folder, 'game'), ...(account && { account }) });
  }
  assert.deepEqual([...records.keys()].sort(), [selected, untouched]);
  const first = records.get(selected)!;
  const other = records.get(untouched)!;
  assert.notEqual(first.game, other.game);
  assert.ok(first.account);
  assert.equal(other.account, undefined);
  return { target: first.game, other: other.game };
}

async function verify(output: string, sandbox: string) {
  const profile = join(sandbox, 'profile');
  // Model pickers reject protected paths including "private". Keep inert local inputs beside the profile sandbox.
  const files = await fixtures(join(output, 'inputs'));
  const originals = await Promise.all(Object.values(files).map(digest));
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
  let step = 'launch';
  try {
    await context.route(/^https?:\/\//u, (route) => {
      requests.push(new URL(route.request().url()).origin);
      return route.abort();
    });
    await context.tracing.start({ snapshots: true, screenshots: true });
    const actual = await application.evaluate(
      ({ dialog, app }, paths) => {
        dialog.showOpenDialog = (async () => {
          const source = paths.shift();
          if (!source) throw new Error('Unexpected file picker.');
          return { canceled: false, filePaths: [source] };
        }) as typeof dialog.showOpenDialog;
        return app.getPath('userData');
      },
      [files.jar, files.model, files.resources, files.shaders],
    );
    assert.equal(relative(await realpath(profile), await realpath(actual)), '');
    const page = (active = await application.firstWindow());
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    const main = page.locator('main');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const click = (name: string) => button(name).click();
    const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click();
    const message = (value: string) => main.getByText(value, { exact: true }).first().waitFor();
    const heading = (name: string) => main.getByRole('heading', { name, exact: true }).waitFor();
    const combo = async (label: string, value: string | RegExp) => {
      await page.getByRole('combobox', { name: label, exact: true }).click();
      await page.getByRole('option', { name: value, exact: true }).click();
    };
    const target = async (name: string) => {
      await combo('Switch instance', new RegExp('^' + name + ' · '));
      await heading('Mods for ' + name);
    };
    const noRequests = async () => {
      assert.deepEqual(errors, []);
      assert.deepEqual(
        (await page.pageErrors()).map((error) => error.message),
        [],
      );
      assert.deepEqual(requests, []);
      assert.equal(await application.evaluate(() => process.env.REZICS_LAUNCHER_TEST_ONLINE_ATTEMPT), undefined);
    };
    const capture = async (name: string) => {
      const visible = await application.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((win) => win.isVisible()),
      );
      assert.deepEqual(visible, [false]);
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo(0, 0);
        await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      });
      await captureWindow(application, page, join(output, name + '.png'));
      const overflow = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('.rail, main, .launcher-top, .rail-games, .library-dialog, [role="tabpanel"]'),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => [el.className, el.scrollWidth - el.clientWidth]),
      );
      assert.deepEqual(overflow, [], name + ' overflow ' + JSON.stringify(overflow));
      await noRequests();
      views.push(name);
    };
    await resize(application, page, 'dark', 1320, 850);
    await button('Offline mode').waitFor();
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await click('Offline mode');
    await openGamesWorkspace(page);
    await heading('Your local library is empty');
    await click('Minecraft collection, 0 games');
    step = 'create two Fabric instances';
    for (const name of [untouched, selected]) {
      await click('Add to Minecraft');
      await page.getByRole('menuitem', { name: 'New instance', exact: true }).click();
      await heading('Create Minecraft instance');
      await main.locator('input[name="name"]').fill(name);
      await message('Minecraft 1.21.1 · Fabric · 0.16.14');
      if (name === selected) await capture('create-fabric');
      await click('Create instance');
      await heading(name);
      await click('Open Minecraft collection');
    }
    step = 'offline players';
    await click('Accounts');
    await heading('Game accounts');
    assert.ok(await button('Sign in with Microsoft').isDisabled());
    for (const name of [override, defaultPlayer]) {
      await click('Add offline player');
      await main.locator('input[name="offlineName"]').fill(name);
      await click('Create offline player');
      await message(name);
    }
    await click('Use as default');
    const defaultText = 'Default for new sessions · ' + defaultPlayer + ' · Offline';
    const instanceText = 'Instance override · ' + override + ' · Offline';
    await message(defaultText);
    await message('Edit this player to link a Microsoft account that owns Minecraft Java.');
    await capture('offline-players');
    step = 'instance player override';
    await click('Open Minecraft collection');
    const games = page.getByRole('list', { name: 'Installed games' });
    await games.getByText(selected, { exact: true }).click();
    await heading(selected);
    await tab('Settings');
    await combo('Use account for this instance', override + ' · Offline');
    await message(instanceText);
    await capture('player-override');
    const { target: game, other } = await installations(profile);
    const verifyEmpty = async () => {
      for (const folder of ['mods', custom, 'resourcepacks', 'shaderpacks'])
        assert.deepEqual(await entries(join(other, folder)), [], untouched + ' received files in ' + folder);
    };
    const verifyFile = async (folder: string, source: string, name = basename(source)) => {
      const directory = join(game, folder);
      assert.deepEqual(await entries(directory), [name]);
      assert.equal(await digest(join(directory, name)), await digest(source));
      await verifyEmpty();
    };
    step = 'browse and switch mod targets';
    await click('Open Minecraft collection');
    await click('Browse mods');
    await heading('Browse mods');
    const targets = main.getByRole('list', { name: 'Minecraft mod targets' });
    assert.equal(await targets.getByRole('button').count(), 2);
    await capture('mod-targets');
    await targets.getByText(untouched, { exact: true }).click();
    await heading('Mods for ' + untouched);
    const emptyMods = 'No mods yet. Find a compatible release or import a JAR.';
    await message(emptyMods);
    await target(selected);
    await message(emptyMods);
    assert.ok(await button('Browse mods online').isDisabled());
    step = 'return to a manual mod change';
    const folder = join(game, 'mods');
    const manual = 'travel.jar';
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, manual), await readFile(files.jar));
    await click('Rescan files');
    await click('Disable ' + manual);
    await button('Undo').waitFor();
    await verifyFile('mods', files.jar, manual + '.disabled');
    await target(untouched);
    await message(emptyMods);
    assert.equal(await button('Undo').count(), 0);
    await target(selected);
    await click('Undo');
    const review = page.getByRole('alertdialog');
    await review.getByText(/fixture_api/).first().waitFor();
    await capture('review-manual-undo');
    await verifyFile('mods', files.jar, manual + '.disabled');
    await click('Enable file');
    await button('Disable ' + manual).waitFor();
    await verifyFile('mods', files.jar, manual);
    await rm(join(folder, manual));
    await click('Rescan files');
    await message(emptyMods);
    step = 'trusted JAR import';
    await click('Import JAR');
    const reviewJar = button('Choose JAR');
    await reviewJar.waitFor();
    await capture('import-jar');
    await reviewJar.click();
    const install = button('Install and enable');
    await install.waitFor();
    assert.ok(await install.isDisabled());
    assert.deepEqual(await entries(join(game, 'mods')), []);
    const checkDependency = async () => {
      const requirement = main
        .locator('li')
        .filter({ has: page.locator('code', { hasText: 'fixture_api' }) })
        .last();
      await requirement.getByText('No matching top-level ID', { exact: true }).waitFor();
      await requirement.getByText('>=1.0', { exact: true }).waitFor();
    };
    await checkDependency();
    await capture('jar-review');
    await main.getByRole('checkbox', { name: /code/iu }).click();
    await install.click();
    const disableMod = 'Disable Yes Steve Model';
    await button(disableMod).waitFor();
    const mods = await entries(join(game, 'mods'));
    assert.equal(mods.length, 1);
    const jar = mods[0]!;
    assert.match(jar, /\.jar$/u);
    await verifyFile('mods', files.jar, jar);
    const details = async () => {
      await main.getByText('Files and dependencies', { exact: true }).click();
      await message('local:yes_steve_model');
      await message('yes_steve_model');
      await message(jar);
      await message(await digest(files.jar));
      assert.match(await main.innerText(), /2\.6\.5/u);
    };
    await details();
    await main.getByText(await digest(files.jar), { exact: true }).scrollIntoViewIfNeeded();
    await capture('mod-details');
    step = 'toggle the installed mod';
    await click(disableMod);
    await button('Enable Yes Steve Model').waitFor();
    await verifyFile('mods', files.jar, jar + '.disabled');
    await tab('Mod resources');
    await main.getByText(/is disabled\. Enable it in Mods/u).waitFor();
    assert.ok(await button('Choose model').isDisabled());
    await tab('Mods');
    await click('Enable Yes Steve Model');
    await button(disableMod).waitFor();
    await verifyFile('mods', files.jar, jar);
    step = 'review and toggle YSM model';
    await tab('Mod resources');
    await message('Mod enabled');
    await click('Choose model');
    await button('Import model').waitFor();
    await main.getByText('SHA-256 checksum', { exact: true }).click();
    await message(await digest(files.model));
    assert.deepEqual(await entries(join(game, custom)), []);
    await capture('model-review');
    await click('Import model');
    await button('Disable Snowfall.ysm').waitFor();
    await verifyFile(custom, files.model);
    await click('Disable Snowfall.ysm');
    await button('Disable model').waitFor();
    await verifyFile(custom, files.model);
    await click('Disable model');
    await button('Enable Snowfall.ysm.disabled').waitFor();
    await verifyFile(custom, files.model, 'Snowfall.ysm.disabled');
    await click('Enable Snowfall.ysm.disabled');
    await click('Enable model');
    await button('Disable Snowfall.ysm').waitFor();
    await verifyFile(custom, files.model);
    await capture('model-enabled');
    await tab('Resources & shaders');
    for (const [kind, folder, source] of [
      ['resource pack', 'resourcepacks', files.resources],
      ['shader pack', 'shaderpacks', files.shaders],
    ] as const) {
      step = 'import and toggle ' + kind;
      if (folder === 'shaderpacks') await tab('Shader packs');
      const name = basename(source);
      await click('Choose ' + kind + ' ZIP');
      await button('Add ' + kind).waitFor();
      await main.getByText('SHA-256 checksum', { exact: true }).click();
      await message(await digest(source));
      assert.deepEqual(await entries(join(game, folder)), []);
      await capture(folder + '-review');
      await click('Add ' + kind);
      await button('Disable ' + name).waitFor();
      await verifyFile(folder, source);
      await click('Disable ' + name);
      await button('Enable ' + name + '.disabled').waitFor();
      await verifyFile(folder, source, name + '.disabled');
      await click('Enable ' + name + '.disabled');
      await button('Disable ' + name).waitFor();
      await verifyFile(folder, source);
    }
    step = 'other instance stays empty';
    await tab('Mods');
    await target(untouched);
    await message(emptyMods);
    assert.equal(await button(disableMod).count(), 0);
    await tab('Mod resources');
    await main.getByText(/No compatible/u).waitFor();
    assert.ok(await button('Choose model').isDisabled());
    assert.equal(await button('Disable Snowfall.ysm').count(), 0);
    await tab('Resources & shaders');
    await message('No resource packs in this instance yet.');
    await tab('Shader packs');
    await message('No shader packs in this instance yet.');
    await tab('Overview');
    await message(defaultText);
    await verifyEmpty();
    await capture('other-instance');
    step = 'persist after reload';
    await page.reload();
    await games.getByText(selected, { exact: true }).click();
    await heading(selected);
    await message(instanceText);
    await tab('Mods');
    await button(disableMod).waitFor();
    await details();
    await checkDependency();
    await tab('Mod resources');
    await button('Disable Snowfall.ysm').waitFor();
    await tab('Resources & shaders');
    await button('Disable Twilight.zip').waitFor();
    await tab('Shader packs');
    await button('Disable Sunrise.zip').waitFor();
    await resize(application, page, 'light', 680, 580);
    await page.getByRole('tab', { name: 'Resources & shaders', exact: true }).scrollIntoViewIfNeeded();
    await capture('compact-shaders');
    await tab('Mod resources');
    await button('Disable Snowfall.ysm').waitFor();
    await capture('compact-models');
    await tab('Mods');
    await button(disableMod).waitFor();
    await capture('compact-mods');
    await details();
    await main.getByText(await digest(files.jar), { exact: true }).scrollIntoViewIfNeeded();
    await capture('compact-mod-details');
    assert.deepEqual(await installations(profile), { target: game, other });
    await verifyFile('mods', files.jar, jar);
    await verifyFile(custom, files.model);
    await verifyFile('resourcepacks', files.resources);
    await verifyFile('shaderpacks', files.shaders);
    assert.deepEqual(await Promise.all(Object.values(files).map(digest)), originals);
    await noRequests();
    await context.tracing.stop();
    const result = {
      status: 'passed',
      views,
      requests,
      errors,
      instances: [selected, untouched],
      defaultPlayer,
      override,
      reviewed: true,
      mod: 'local:yes_steve_model',
      version: '2.6.5',
      isolated: true,
      persisted: true,
    };
    await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error('Failed step', step);
    if (active && !active.isClosed()) {
      await captureWindow(application, active, join(output, 'failure.png')).catch(() => {});
      console.error(
        (
          await active
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(-1800),
      );
    }
    await context.tracing.stop({ path: join(output, 'trace.zip') }).catch(() => {});
    await writeFile(
      join(output, 'result.json'),
      JSON.stringify(
        {
          status: 'failed',
          step,
          views,
          requests,
          errors,
          failure: String(error),
        },
        null,
        2,
      ),
    );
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
console.log('Minecraft check output', output);
try {
  await verify(output, sandbox);
} finally {
  assert.equal(dirname(sandbox), output);
  assert.equal(relative(await realpath(base), await realpath(sandbox)), join(basename(output), 'private'));
  await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

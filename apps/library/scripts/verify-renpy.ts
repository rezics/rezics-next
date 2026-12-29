import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, writeFile, realpath, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright';
import { captureWindow, desktopBinary, desktopEnvironment, openGamesWorkspace, resize } from './desktop-fixture.ts';

const root = resolve(import.meta.dirname, '..');
const archive = process.env.REZICS_TEST_RENPY;
assert(
  archive && process.platform === 'linux' && process.arch === 'x64',
  'Set REZICS_TEST_RENPY to the Linux SDK archive on Linux x64.',
);
assert.deepEqual(JSON.parse(await readFile(join(root, '.temp/app/debug-check.json'), 'utf8')), { debug: true });
const base = join(root, '.temp/desktop-checks');
await mkdir(base, { recursive: true });
const output = await mkdtemp(join(base, 'run-'));
const home = join(output, 'private');
const profile = join(home, 'profile');
const library = join(home, 'novels');
const title = 'Lantern Crossing';
const edition = 'Lantern Crossing Festival';
const install = join(library, title);
const game = join(install, 'game');
const local = join(game, 'saves');
const user = join(home, '.renpy', 'Pier-4281');
const slot = (directory: string) => readFile(join(directory, '1-1-LT1.save'));

async function prepare() {
  // Extract only the reviewed Linux runtime. Never import an existing novel or player profile.
  const bytes = await readFile(archive!);
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    '7a687929dc1db3672c92f2f2d950629ea0651dd72677d2e2fd1b59bfdbec7406',
  );
  await mkdir(install, { recursive: true });
  await mkdir(profile);
  execFileSync(
    'tar',
    [
      '-xjf',
      '-',
      '--strip-components=1',
      '-C',
      install,
      ...['renpy', 'renpy.sh', 'renpy.py', 'lib/py3-linux-x86_64', 'lib/python3.12'].map(
        (path) => 'renpy-8.6.2-sdk/' + path,
      ),
    ],
    { input: bytes, env: { PATH: process.env.PATH } },
  );
  for (const file of ['renpy.sh', 'renpy.py', 'lib/py3-linux-x86_64/renpy']) {
    await rename(join(install, file), join(install, file.replace('renpy', 'Lantern')));
  }
  await cp(resolve(root, '../../examples/launcher/renpy'), game, { recursive: true });
  // Two independent distributions can declare the same config.save_directory.
  const other = join(library, edition);
  await cp(install, other, { recursive: true });
  const options = join(other, 'game', 'options.rpy');
  await writeFile(options, (await readFile(options, 'utf8')).replace(title, edition));
}

async function play(original?: Buffer) {
  const app = await _electron.launch({
    executablePath: await desktopBinary(),
    cwd: root,
    env: {
      ...desktopEnvironment(home, 'http://127.0.0.1:1'),
      XDG_RUNTIME_DIR: process.env.REZICS_TEST_TMPDIR || home,
      SDL_AUDIODRIVER: 'dummy',
      SDL_VIDEODRIVER: 'x11',
      LIBGL_ALWAYS_SOFTWARE: '1',
    },
    chromiumSandbox: true,
    artifactsDir: join(home, 'artifacts'),
    args: [
      '--user-data-dir=' + profile,
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '.',
    ],
  });
  try {
    const actual = await app.evaluate(({ app, dialog }, folder) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog;
      return app.getPath('userData');
    }, library);
    assert.equal(await realpath(actual), await realpath(profile));
    const page = await app.firstWindow();
    page.setDefaultTimeout(25_000);
    await resize(app, page, 'dark', 1320, 850);
    await page.context().setOffline(true);
    const main = page.locator('main');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const click = (name: string) => button(name).click();
    const saves = () => page.getByRole('tab', { name: 'Saves', exact: true }).click();
    const tile = main.getByRole('list', { name: 'Installed games' }).getByText(title, { exact: true });
    await button('Offline mode').or(tile).first().waitFor();
    if (await button('Offline mode').isVisible()) {
      await click('Offline mode');
      await openGamesWorkspace(page);
    }
    if (!original) {
      await click('Visual novels collection, 0 games');
      await click('Add to Visual novels');
      await page.getByRole('menuitem', { name: 'Scan a visual novel folder' }).click();
      await click('Choose folder');
      await click('Import selected (2)');
      await click('Back to Installed');
    }
    await tile.click();
    await main.getByText('Ren’Py detected', { exact: true }).waitFor();
    if (original) {
      await saves();
      await click('Preview restore');
      const restore = button('Restore shared saves');
      await restore.waitFor();
      assert(await restore.isDisabled());
      await main.locator('.target').getByText(edition, { exact: true }).waitFor();
      await restore.scrollIntoViewIfNeeded();
      await captureWindow(app, page, join(output, 'destinations.png'));
      await main.getByRole('checkbox', { name: /I understand this changes saves/ }).click();
      await restore.click();
      await main.getByText('Backup restored.').waitFor();
      assert.deepEqual(await slot(local), original);
      assert.deepEqual(await slot(user), original);
    }
    await click('Play');
    await saves();
    // An automatic backup appears only after the game process exits.
    await button('Preview restore')
      .nth(original ? 1 : 0)
      .waitFor();
    await captureWindow(app, page, join(output, original ? 'returned.png' : 'saved.png'));
    if (original)
      assert.equal(await readFile(join(game, 'returned.txt'), 'utf8'), 'The last ferry is ready to return.');
    assert.equal(await app.evaluate(() => process.env.REZICS_LAUNCHER_TEST_ONLINE_ATTEMPT), undefined);
  } finally {
    await app.close();
  }
}

console.log('Ren’Py desktop evidence', output);
try {
  await prepare();
  await play();
  const original = await slot(local);
  assert.deepEqual(await slot(user), original);
  for (const directory of [local, user]) await rm(directory, { recursive: true });
  await play(original);
  console.log('Restored both save locations and read the checkpoint in Ren’Py 8.6.2.');
} finally {
  await rm(home, { recursive: true, force: true, maxRetries: 5 });
}

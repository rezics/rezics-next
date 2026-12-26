import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { withPhones } from './android-host.mjs';
import {
  account,
  button,
  click,
  dialog,
  field,
  onboard,
  pair,
  pass,
  rotatePassword,
  save,
  shown,
  title,
  unlock,
} from './actors.mjs';
import { fixture } from './fixture.mjs';

const row = (page, name) => page.getByRole('button', { name: new RegExp(name) });

await fixture(
  async (ctx) => {
    const web = await ctx.browser.newPage();
    await web.goto(ctx.url);
    await onboard(web);
    await save(web, title);
    await click(web, 'Settings');
    await pair(web, ctx, account);
    await shown(web, 'Synced');
    await click(web, 'Settings');

    await withPhones(
      ctx,
      [process.env.VAULT_ANDROID_SERIAL],
      async ({ adb, api, pkg, open, stop, link, unlink, launch }) => {
        link();
        const phone = await open();
        await click(phone, 'Use local profile');
        await field(phone, 'New master password').waitFor();
        await pair(phone, ctx, account);
        await unlock(phone);
        await row(phone, title).click();
        await shown(phone, 'Synced');
        console.info('Passed · Android paired with the web profile and opened its first credential');

        await click(phone, 'Edit');
        await field(dialog(phone), 'Title').fill('Android draft');
        if (api === 35) {
          // The launcher can keep the foreground activity alive in its card.
          // The stored task snapshot cannot tell us what that card displays.
          await click(dialog(phone), 'Show secret');
          adb('shell', 'input', 'keyevent', 'KEYCODE_APP_SWITCH');
          try {
            await phone.waitForFunction(() => getComputedStyle(document.body).opacity === '0');
          } finally {
            launch();
          }
          await button(dialog(phone), 'Show secret').waitFor();
          assert.equal(await field(dialog(phone), 'Title').inputValue(), 'Android draft');
          console.info('Passed · switching directly to Overview covered the live editor and remasked its secret');
        }
        await click(dialog(phone), 'Show secret');
        await phone.evaluate(() => {
          window.hostEvents = [];
          window.addEventListener('vault:suspend', () => {
            window.hostEvents.push('vault:suspend');
            window.coveredOnPause = getComputedStyle(document.body).opacity === '0';
          });
          window.addEventListener('vault:resume', () => window.hostEvents.push('vault:resume'));
        });
        adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
        try {
          await row(web, title).click();
          await save(web, 'Desktop revision', 'Edit');
          await save(web, 'While away');
          await shown(web, 'Synced');
          // Android 15's reference emulator reports the actual task snapshot that
          // Overview retained. Checking the DOM cover alone misses early capture.
          if (api === 35) {
            const snapshot = adb('shell', 'dumpsys', 'window')
              .split('\n')
              .find(
                (line) =>
                  line.includes('snapshot=TaskSnapshot{') && line.includes('mTopActivityComponent=' + pkg + '/'),
              );
            assert.ok(snapshot?.includes('mIsRealSnapshot=false'), 'Overview must use a placeholder for the editor.');
            console.info('Passed · Android Overview retained a placeholder while the editor was suspended');
          }
        } finally {
          launch();
        }
        await phone.waitForFunction(() => window.hostEvents.includes('vault:resume'));
        const events = await phone.evaluate(() => window.hostEvents);
        assert.ok(events.includes('vault:suspend') && events.indexOf('vault:suspend') < events.indexOf('vault:resume'));
        assert.ok(await phone.evaluate(() => window.coveredOnPause));
        await button(dialog(phone), 'Show secret').waitFor();
        assert.equal(await field(dialog(phone), 'Secret').getAttribute('type'), 'password');
        assert.equal(await field(dialog(phone), 'Title').inputValue(), 'Android draft');
        const review = dialog(phone);
        await review.getByRole('heading', { name: 'Desktop revision', exact: true }).waitFor();
        await button(review, 'Reveal Secret').waitFor();
        assert.ok(await button(review, 'Save draft').isDisabled());
        await review
          .getByRole('combobox', { name: 'How to save your draft' })
          .selectOption({ label: 'Merge all current versions' });
        await click(review, 'Save draft');
        await row(web, 'Android draft').waitFor();
        await shown(phone, 'Synced');
        await shown(web, 'Synced');
        assert.equal(
          ctx.sql(
            'SELECT count(*) FROM vault_revisions draft JOIN vault_revisions other ON draft.parents=ARRAY[other.id] AND draft.item=other.item WHERE draft.seq=5 AND other.seq=3',
          ),
          '1',
        );
        console.info('Passed · Android remasked and retained the open draft, then merged the reviewed web revision');

        await stop(phone);
        unlink();
        await save(web, 'While stopped');
        await shown(web, 'Synced');
        const restarted = await open();
        await unlock(restarted);
        await row(restarted, 'Android draft').waitFor();
        await row(restarted, 'While away').waitFor();
        await shown(restarted, 'Offline');
        assert.equal(await row(restarted, 'While stopped').count(), 0);
        const local = randomBytes(24).toString('hex');
        const synced = randomBytes(24).toString('hex');
        await rotatePassword(restarted, pass, local, false);
        await row(restarted, 'Android draft').click();
        for (let i = 1; i <= 3; i++) await save(restarted, 'Phone edit ' + i, 'Edit');
        await stop(restarted);
        await rotatePassword(web, pass, synced, true);
        const queued = await open();
        await unlock(queued, local);
        await row(queued, 'Phone edit 3').waitFor();
        await shown(queued, 'Offline · 3');
        assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '6');
        const uploads = [];
        const reads = [];
        queued.on('response', (response) => {
          if (response.ok() && response.request().method() === 'POST' && /\/(commits|push)$/.test(response.url()))
            uploads.push(response.request().postDataJSON().batches?.length ?? 1);
          if (response.ok() && response.request().method() === 'GET' && response.url().includes('/changes?'))
            reads.push(new URL(response.url()).searchParams.get('after'));
        });
        link();
        const start = performance.now();
        await row(queued, 'While stopped').waitFor();
        await row(web, 'Phone edit 3').waitFor();
        const elapsed = Math.round(performance.now() - start);
        await shown(queued, 'Items synced');
        assert.deepEqual(uploads, [3]);
        assert.deepEqual(reads, ['5'], 'Only the missing web edit should require a history read');
        assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '2');
        assert.equal(
          ctx.sql('SELECT count(*),count(DISTINCT device),count(DISTINCT recorded) FROM vault_commits'),
          '9|2|9',
        );
        console.info(
          'Passed · Android reopened offline twice, sent three edits in one upload and caught up both ways in ' +
            elapsed +
            ' ms',
        );
        await click(queued, 'Review master password');
        const decision = dialog(queued);
        await decision.getByRole('combobox', { name: 'Master password to keep' }).selectOption('device');
        await field(decision, 'Synced master password').fill(synced);
        await field(decision, 'Master password on this device').fill(local);
        await click(decision, 'Confirm choice');
        await shown(queued, 'Synced');
        await save(queued, 'After password review');
        await row(web, 'After password review').waitFor();
        await shown(queued, 'Synced');
        assert.deepEqual(reads, ['5']);
        await web.context().setOffline(true);
        await click(web, 'Lock');
        await unlock(web, local);
        await row(web, 'Phone edit 3').waitFor();
        await click(queued, 'Lock');
        await field(queued, 'Master password').waitFor();
        assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '10');
        console.info(
          'Passed · the native password review published the Android password and the web app unlocked offline',
        );

        await stop(queued);
        unlink();
        const copy = await open();
        await unlock(copy, local);
        await shown(copy, 'Offline');
        await row(copy, 'After password review').waitFor();
        await copy.getByRole('combobox', { name: 'View' }).selectOption('history');
        const commits = copy.locator('select').filter({ has: copy.locator('option', { hasText: '#10 ·' }) });
        await commits.waitFor();
        assert.equal(await commits.locator('option').count(), 10);
        console.info('Passed · Android read only the missing web edit and reopened all ten commits offline');
      },
    );
  },
  undefined,
  ['http://tauri.localhost'],
);

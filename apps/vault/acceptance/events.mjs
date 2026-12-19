import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { fixture } from './fixture.mjs';
import { account, click, dialog, field, onboard, pair, save, shown, title, unlock } from './actors.mjs';

await fixture(async (ctx) => {
  const { browser, url } = ctx;
  const a = await browser.newPage();
  await a.goto(url);
  await onboard(a);
  await save(a, title);
  await click(a, 'Settings');
  await pair(a, ctx, account);
  await shown(a, 'Synced');
  await click(a, 'Settings');
  await a.getByRole('button', { name: /Synthetic login/ }).click();

  const b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const stalled = Promise.withResolvers();
  let requests = 0;
  await b.route('**/v1/events', async (route) => {
    // A half-open connection has no data and no close event. All ordinary API calls still work.
    if (++requests === 1) {
      await stalled.promise;
      return route.abort().catch(() => {});
    }
    return route.continue();
  });
  try {
    await b.goto(url);
    await pair(b, ctx, account);
    await unlock(b);
    await b.getByRole('button', { name: /Synthetic login/ }).waitFor();
    await shown(b, 'Synced');
    assert.equal(requests, 1);
    const received = async (name, timeout) => {
      await click(a, 'Edit');
      await field(dialog(a), 'Title').fill(name);
      const start = performance.now();
      await click(dialog(a), 'Save');
      await b.getByRole('button', { name: new RegExp(name) }).waitFor({ timeout });
      await shown(a, 'Synced');
      return Math.round(performance.now() - start);
    };
    console.info('Ready · stalled event stream, second device loaded');
    const resumed = b.waitForResponse(ctx.sync + '/v1/events', { timeout: 12000 });
    const first = await received('First update', 10000);
    console.info('Recovered · missing event delivered in ' + first + ' ms');
    assert.ok((await resumed).ok());
    assert.ok(requests >= 2);
    const samples = [];
    for (let i = 1; i <= 6; i++) samples.push(await received('Live update ' + i, 10000));
    console.info('Passed · automatic delivery after reconnect in ms', samples);
    for (const page of [a, b])
      await page.route(/\/v1\/(?!events)/, async (route) => {
        await delay(80);
        await route.continue();
      });
    const delayed = [];
    for (let i = 1; i <= 6; i++) delayed.push(await received('Delayed update ' + i, 10000));
    console.info('Passed · automatic delivery with 80 ms added per REST call in ms', delayed);
  } finally {
    stalled.resolve();
  }
});

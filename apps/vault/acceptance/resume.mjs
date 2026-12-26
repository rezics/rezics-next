import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { account, button, click, dialog, field, onboard, pair, save, shown, title, unlock } from './actors.mjs';
import { fixture } from './fixture.mjs';

await fixture(async (ctx) => {
  const { browser, url, sql } = ctx;
  const owner = await browser.newPage();
  await owner.goto(url);
  await onboard(owner);
  await save(owner, title);
  await click(owner, 'Settings');
  await pair(owner, ctx, account);
  await shown(owner, 'Synced');
  await click(owner, 'Settings');
  await owner.getByRole('button', { name: /Synthetic login/ }).click();

  const peer = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  peer.setDefaultTimeout(10000);
  const session = await peer.context().newCDPSession(peer);
  await session.send('Network.enable');
  let stream;
  let arrivals = 0;
  let release;
  session.on('Network.responseReceived', ({ requestId, response }) => {
    if (response.url === ctx.sync + '/v1/events') {
      stream = requestId;
      arrivals++;
    }
  });
  session.on('Network.dataReceived', ({ requestId }) => {
    if (requestId === stream) release?.();
  });
  await peer.goto(url);
  await pair(peer, ctx, account);
  await unlock(peer);
  const row = (name) => peer.getByRole('button', { name: new RegExp(name) });
  await row(title).waitFor();
  await shown(peer, 'Synced');
  assert.ok(stream);
  const edit = async (name) => {
    await click(owner, 'Edit');
    await field(dialog(owner), 'Title').fill(name);
    await click(dialog(owner), 'Save');
    await owner.getByRole('heading', { name, exact: true }).waitFor();
    await shown(owner, 'Synced');
  };

  const reads = [];
  const observe = (request) => {
    if (request.method() === 'GET' && request.url().startsWith(ctx.sync + '/v1/'))
      reads.push(new URL(request.url()).pathname);
  };
  peer.on('request', observe);
  const response = peer.waitForResponse(ctx.sync + '/v1/sync');
  await click(peer, 'Sync now');
  await (await response).finished();
  await shown(peer, 'Synced');
  peer.off('request', observe);
  assert.deepEqual(reads, ['/v1/sync']);
  console.info('Passed · one overview request for an unchanged vault');

  // The overview was read before the edit. The device has yet to process that response.
  const held = Promise.withResolvers();
  const event = Promise.withResolvers();
  await peer.route(
    '**/v1/sync',
    async (route) => {
      const response = await route.fetch();
      held.resolve();
      await event.promise;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  try {
    await click(peer, 'Sync now');
    await bounded(held.promise, 'Missing sync overview');
    release = event.resolve;
    await edit('Late hint');
    await bounded(event.promise, 'No event arrived during the active read');
    await row('Late hint').waitFor();
    console.info('Passed · the last notification of a running sync still reached the peer');
  } finally {
    release = undefined;
    event.resolve();
  }

  // Keep an old response hanging while the device reconnects. The previous request's 30 s
  // deadline and 60 s fallback poll must not hold the next connection open.
  const stalled = Promise.withResolvers();
  const online = Promise.withResolvers();
  await peer.route(
    '**/v1/sync',
    async (route) => {
      stalled.resolve();
      await online.promise;
      await route.abort().catch(() => {});
    },
    { times: 1 },
  );
  try {
    await shown(peer, 'Synced');
    await click(peer, 'Sync now');
    await bounded(stalled.promise, 'Missing sync overview');
    await peer.evaluate(() => window.dispatchEvent(new Event('offline')));
    await edit('New network');
    const before = arrivals;
    const start = performance.now();
    await peer.evaluate(() => window.dispatchEvent(new Event('online')));
    await row('New network').waitFor();
    await shown(peer, 'Synced');
    assert.ok(arrivals > before);
    console.info(
      'Passed · network change replaced a stalled transfer in ' + Math.round(performance.now() - start) + ' ms',
    );
  } finally {
    online.resolve();
  }

  const previous = arrivals;
  // Playwright keeps its pages active. Drive the document events directly and verify
  // that the client cancels the real HTTP stream before the remote write.
  const cancelled = Promise.withResolvers();
  const oldStream = stream;
  session.on('Network.loadingFailed', ({ requestId, canceled }) => {
    if (requestId === oldStream && canceled) cancelled.resolve();
  });
  await peer.evaluate(() => document.dispatchEvent(new Event('freeze')));
  try {
    await bounded(cancelled.promise, 'The client left its stream open during freeze');
    await edit('Edited while frozen');
    assert.equal(arrivals, previous);
  } finally {
    await peer.evaluate(() => document.dispatchEvent(new Event('resume')));
  }
  await row('Edited while frozen').click();
  await shown(peer, 'Synced');
  assert.ok(arrivals > previous);
  console.info('Passed · document freeze and resume events replaced the stream and caught up');

  const suspend = async () => {
    assert.ok(
      await peer.evaluate(() => {
        window.dispatchEvent(new Event('vault:suspend'));
        return (
          document.documentElement.hasAttribute('data-vault-covered') && getComputedStyle(document.body).opacity === '0'
        );
      }),
    );
  };
  const resume = () => peer.evaluate(() => window.dispatchEvent(new Event('vault:resume')));
  await click(peer, 'Reveal Secret');
  await suspend();
  await resume();
  await button(peer, 'Reveal Secret').waitFor();
  await click(peer, 'Edit');
  const draft = 'Offline draft';
  await field(dialog(peer), 'Title').fill(draft);
  await click(dialog(peer), 'Show secret');
  assert.equal(await field(dialog(peer), 'Secret').getAttribute('type'), 'text');
  await suspend();
  await resume();
  await button(dialog(peer), 'Show secret').waitFor();
  assert.equal(await field(dialog(peer), 'Secret').getAttribute('type'), 'password');
  assert.equal(await field(dialog(peer), 'Title').inputValue(), draft);
  console.info('Passed · WebView suspension covered the dialog, preserved the draft and remasked the secret');

  await peer.context().setOffline(true);
  await click(dialog(peer), 'Save');
  await peer.getByRole('heading', { name: draft, exact: true }).waitFor();
  await peer.getByRole('combobox', { name: 'View' }).selectOption('history');
  const commits = peer.locator('select').filter({ has: peer.locator('option', { hasText: '#5 ·' }) });
  await peer.getByRole('button', { name: /On this device · 1/ }).click();
  const pending = await peer
    .locator('select')
    .filter({ has: peer.locator('option', { hasText: 'Local ·' }) })
    .inputValue();
  const cutoff = await peer.evaluate(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, -1),
  );
  await click(peer, 'Filter commits');
  const time = field(peer, 'At or before local time');
  await time.fill(cutoff);
  assert.notEqual(await commits.inputValue(), pending);
  assert.equal(await commits.inputValue(), await commits.locator('option').first().getAttribute('value'));
  await peer.context().setOffline(false);
  await owner.getByRole('button', { name: draft }).waitFor();
  await shown(peer, 'Synced');
  assert.equal(await commits.locator('option', { hasText: '#6 ·' }).count(), 0);
  assert.equal(await commits.inputValue(), await commits.locator('option', { hasText: '#5 ·' }).getAttribute('value'));
  assert.equal(Date.parse(await time.inputValue()), Date.parse(cutoff));
  await time.fill('');
  assert.equal(await commits.locator('option', { hasText: '#6 ·' }).getAttribute('value'), pending);
  console.info('Passed · the selected instant stayed fixed when an offline draft acquired a later commit time');

  await suspend();
  await peer.clock.setFixedTime(new Date(Date.now() + 301000));
  const exposed = await peer.evaluate(() => {
    window.dispatchEvent(new Event('vault:resume'));
    return (
      document.documentElement.hasAttribute('data-vault-covered') ||
      document.body.textContent.includes('Edited while frozen')
    );
  });
  assert.equal(exposed, false);
  await unlock(peer);
  await row(draft).waitFor();
  console.info('Passed · returning after five minutes showed the lock screen before any item');
  assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
});

function bounded(promise, message) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Error(message)), 10000).unref())]);
}

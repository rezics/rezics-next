import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { account, attach, click, onboard, pair, restored, save, shown, title, unlock } from './actors.mjs';
import { fixture } from './fixture.mjs';

async function pace(source, destination) {
  try {
    const chunks = [];
    for await (const chunk of source) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const size = Math.floor(bytes.length / 3);
    destination.write(bytes.subarray(0, size));
    await sleep(16000);
    if (destination.destroyed) return;
    destination.write(bytes.subarray(size, size * 2));
    await sleep(16000);
    if (!destination.destroyed) destination.end(bytes.subarray(size * 2));
  } catch {
    destination.destroy();
  }
}

// Pace the actual encrypted bodies over loopback. Keep the browser's network stack,
// session cancellation and timeouts intact. All other traffic, including events, streams normally.
await fixture(async (ctx) => {
  const owner = await ctx.browser.newPage();
  await owner.goto(ctx.url);
  await onboard(owner);
  await save(owner, title);
  await click(owner, 'Settings');
  await pair(owner, ctx, account);
  await shown(owner, 'Synced');
  await click(owner, 'All items');

  let pages = 0;
  let uploads = 0;
  const proxy = createServer((incoming, outgoing) => {
    const upstream = request(ctx.sync + incoming.url, { method: incoming.method, headers: incoming.headers });
    outgoing.on('close', () => upstream.destroy());
    upstream.on('error', () => outgoing.destroy());
    upstream.on('response', (response) => {
      response.on('error', () => outgoing.destroy());
      outgoing.writeHead(response.statusCode, response.headers);
      if (incoming.method !== 'GET' || !incoming.url.includes('/changes?') || response.statusCode !== 200)
        return response.pipe(outgoing);
      if (++pages > 1) return response.pipe(outgoing);
      void pace(response, outgoing);
    });
    if (incoming.method === 'POST' && incoming.url.endsWith('/commits') && ++uploads === 1)
      void pace(incoming, upstream);
    else incoming.pipe(upstream);
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const peer = await ctx.browser.newPage();
  try {
    await peer.goto(ctx.url);
    await pair(peer, { ...ctx, sync: 'http://127.0.0.1:' + proxy.address().port }, account);
    await unlock(peer);
    await peer.getByRole('button', { name: /Synthetic login/ }).waitFor({ timeout: 47000 });
    await shown(peer, 'Synced');
    await restored(peer);
    assert.equal(pages, 1, 'An active download was restarted');
    console.info('Passed · a single history request delivered all three chunks over 32 seconds');

    await attach(peer, 'Slow upload', randomBytes(768 * 1024));
    await owner.getByRole('button', { name: /Slow upload/ }).waitFor({ timeout: 50000 });
    await shown(peer, 'Synced');
    assert.equal(uploads, 1, 'A large upload restarted before the receipt arrived');
    assert.equal(pages, 1, 'The writer had to fetch the uploaded attachment');
    console.info('Passed · a single attachment upload delivered all three chunks over 32 seconds');
  } finally {
    await peer.close();
    proxy.close();
    proxy.closeAllConnections();
  }
});

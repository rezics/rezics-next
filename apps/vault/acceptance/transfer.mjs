import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { account, click, onboard, pair, restored, save, shown, title, unlock } from './actors.mjs';
import { fixture } from './fixture.mjs';

// Pace the actual encrypted response over loopback. Keep the browser's network stack,
// session cancellation and timeouts intact. All other traffic, including events, streams normally.
await fixture(async (ctx) => {
  const owner = await ctx.browser.newPage();
  await owner.goto(ctx.url);
  await onboard(owner);
  await save(owner, title);
  await click(owner, 'Settings');
  await pair(owner, ctx, account);
  await shown(owner, 'Synced');

  let pages = 0;
  const proxy = createServer((incoming, outgoing) => {
    const upstream = request(ctx.sync + incoming.url, { method: incoming.method, headers: incoming.headers });
    outgoing.on('close', () => upstream.destroy());
    upstream.on('error', () => outgoing.destroy());
    upstream.on('response', async (response) => {
      response.on('error', () => outgoing.destroy());
      outgoing.writeHead(response.statusCode, response.headers);
      if (incoming.method !== 'GET' || !incoming.url.includes('/changes?') || response.statusCode !== 200)
        return response.pipe(outgoing);
      if (++pages > 1) return response.pipe(outgoing);
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        const bytes = Buffer.concat(chunks);
        const size = Math.floor(bytes.length / 3);
        outgoing.write(bytes.subarray(0, size));
        await sleep(16000);
        outgoing.write(bytes.subarray(size, size * 2));
        await sleep(16000);
        outgoing.end(bytes.subarray(size * 2));
      } catch {
        outgoing.destroy();
      }
    });
    incoming.pipe(upstream);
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
  } finally {
    await peer.close();
    proxy.close();
    proxy.closeAllConnections();
  }
});

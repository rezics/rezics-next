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
  const uploads = [];
  const downloads = [];
  const receipts = [];
  let pending;
  const proxy = createServer((incoming, outgoing) => {
    const committing = incoming.method === 'POST' && incoming.url.endsWith('/commits');
    if (committing && !receipts.length) {
      // Simulate a staged part disappearing between the client's last PUT and publication.
      ctx.sql(`DELETE FROM vault_chunks c USING vault_objects o
        WHERE c.object_id=o.id AND o.touched IS NOT NULL AND c.position=0`);
    }
    const upstream = request(ctx.sync + incoming.url, { method: incoming.method, headers: incoming.headers });
    outgoing.on('close', () => upstream.destroy());
    upstream.on('error', () => outgoing.destroy());
    upstream.on('response', (response) => {
      response.on('error', () => outgoing.destroy());
      if (committing) receipts.push(response.statusCode);
      if (incoming.method === 'PUT' && incoming.url.includes('/objects/') && response.statusCode === 200) {
        uploads.push(Number(incoming.url.split('/').at(-1)));
        // Lose an acknowledgement after PostgreSQL persisted the second chunk.
        if (uploads.length === 2) {
          pending = ctx.sql(`SELECT count(*),count(touched),(SELECT count(*) FROM vault_commits)
            FROM vault_objects o JOIN vault_chunks c ON c.object_id=o.id`);
          return outgoing.destroy();
        }
      }
      outgoing.writeHead(response.statusCode, response.headers);
      if (incoming.method !== 'GET' || !incoming.url.includes('/changes?') || response.statusCode !== 200)
        return response.pipe(outgoing);
      if (++pages > 1) return response.pipe(outgoing);
      void pace(response, outgoing);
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

    await owner.route(/\/objects\/.+\/\d+$/, async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      downloads.push(Number(route.request().url().split('/').at(-1)));
      if (downloads.length === 2) return route.abort();
      await route.continue();
    });
    await attach(peer, 'Interrupted transfer', randomBytes(768 * 1024));
    await owner.getByRole('button', { name: /Interrupted transfer/ }).waitFor({ timeout: 50000 });
    await shown(peer, 'Synced');
    assert.equal(pending, '2|2|2', 'An incomplete upload became visible as a commit');
    assert.deepEqual(receipts, [409, 200], 'The server committed an incomplete attachment');
    assert.deepEqual(uploads, [0, 1, 2, 0], 'Upload repeated a staged part');
    assert.deepEqual(downloads, [0, 1, 1, 2], 'Download restarted a verified prefix');
    assert.equal(pages, 1, 'The writer had to fetch the uploaded attachment');
    console.info('Passed · interrupted attachment upload and download resumed from the missing chunk');
  } finally {
    await peer.close();
    proxy.close();
    proxy.closeAllConnections();
  }
});

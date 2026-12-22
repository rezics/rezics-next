import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  account,
  attach,
  click,
  createProfile,
  dialog,
  field,
  onboard,
  pair,
  restored,
  save,
  shown,
  title,
  unlock,
} from './actors.mjs';
import { fixture } from './fixture.mjs';

function downloads(page) {
  const responses = [];
  page.on('response', (response) => {
    if (response.request().method() === 'GET' && response.ok() && response.url().includes('/changes?'))
      responses.push(response);
  });
  return () =>
    Promise.all(
      responses.map(async (response) => {
        const body = await response.body();
        const { next, commits } = JSON.parse(body);
        const after = Number(new URL(response.url()).searchParams.get('after'));
        return { range: [after, next], sequences: commits.map((commit) => commit.seq), bytes: body.length };
      }),
    );
}

await fixture(async (ctx) => {
  const { browser, url, sql } = ctx;
  const owner = await browser.newPage();
  await owner.addInitScript(() => {
    delete window.showSaveFilePicker;
  });
  await owner.goto(url);
  const { destroy } = await onboard(owner);
  // Include an empty file, an exact chunk boundary and a short final chunk.
  const files = [768, 0, 1535].map((kib, index) => ({
    name: 'Sample ' + (index + 1),
    buffer: randomBytes(kib * 1024),
  }));
  for (const { name, buffer } of files) await attach(owner, name, buffer);
  await save(owner, title);
  await click(owner, 'Settings');
  const echoed = downloads(owner);
  await pair(owner, ctx, account);
  await shown(owner, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '5');
  assert.equal(sql('SELECT count(*) FROM vault_chunks'), '10');
  assert.equal(sql('SELECT count(*) FROM vault_objects WHERE touched IS NOT NULL'), '0');
  assert.deepEqual(await echoed(), [], 'Writer downloaded the history it just uploaded');
  await owner.context().setOffline(true);
  await owner.reload();
  await unlock(owner);
  await restored(owner);
  await click(owner, 'Settings');
  const downloading = owner.waitForEvent('download');
  await click(owner, 'Export backup');
  const archive = JSON.parse(readFileSync(await (await downloading).path(), 'utf8'));
  const records = (tag) => archive.records.filter(([kind]) => kind === tag).map(([, value]) => value);
  const [copy] = records('replica');
  assert.equal(copy.cursor, 5);
  assert.equal(copy.directory.head, 5);
  assert.equal(records('pending').length, 0);
  assert.equal(records('chunk').length, 10);
  assert.deepEqual(
    records('commit').map(({ id, seq, actor, device, recorded }) => [id, seq, actor, device, recorded]),
    JSON.parse(
      sql(`SELECT json_agg(json_build_array(id,seq,actor,device,
      to_char(recorded AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ORDER BY seq) FROM vault_commits`),
    ),
  );
  await owner.context().setOffline(false);
  await shown(owner, 'Synced');
  console.info('Passed · writer downloaded no changes and retained all five server receipts after offline restart');

  const peer = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  const received = downloads(peer);
  const parts = [];
  peer.on('response', (response) => {
    if (response.ok() && response.request().method() === 'GET' && response.url().includes('/objects/'))
      parts.push(response.url());
  });
  await peer.goto(url);
  await pair(peer, ctx, account);
  await unlock(peer);
  await peer.getByRole('button', { name: /Sample 1/ }).waitFor();
  await shown(peer, 'Synced');
  const pages = await received();
  assert.deepEqual(
    pages.map((page) => page.range),
    [[0, 5]],
  );
  assert.deepEqual(pages[0].sequences, [1, 2, 3, 4, 5]);
  assert.ok(pages[0].bytes < 32768, 'File bodies were included in the history page');
  assert.equal(new Set(parts).size, 10);
  await peer.context().setOffline(true);
  await peer.reload();
  await unlock(peer);
  for (const { name, buffer } of files) {
    await peer.getByRole('button', { name: new RegExp(name) }).click();
    const download = peer.waitForEvent('download');
    await click(peer, 'Save decrypted file');
    const saved = await download;
    assert.equal(saved.suggestedFilename(), name + '.bin');
    assert.ok(readFileSync(await saved.path()).equals(buffer));
    await click(peer, 'Back to items');
  }
  await restored(peer);
  await peer.close();
  console.info('Passed · one small history page and ten independent chunks recovered three offline attachments');

  const reader = await browser.newPage();
  await reader.goto(url);
  await createProfile(reader);
  await click(reader, 'Settings');
  await pair(reader, ctx, 'reader@example.invalid');
  await shown(reader, 'Synced');
  await click(reader, 'Settings');
  const shared = downloads(reader);
  let readParts = 0;
  reader.on('request', (request) => {
    if (request.url().includes('/objects/')) readParts++;
  });

  await click(owner, 'Settings');
  await click(owner, 'Access and activity');
  async function grant(label) {
    await field(owner, 'Recipient profile ID').fill(
      sql("SELECT id FROM vault_profiles WHERE account='reader@example.invalid'"),
    );
    await owner
      .locator('select')
      .filter({ has: owner.locator('option', { hasText: 'Entire vault' }) })
      .selectOption({ label });
    await click(owner, 'Review access');
    await dialog(owner).getByRole('checkbox').click();
    await click(dialog(owner), 'Grant access');
    await dialog(owner).waitFor({ state: 'hidden' });
  }
  await grant(title);
  await restored(reader);
  const restricted = await shared();
  assert.deepEqual(
    restricted.map((page) => page.range),
    [[0, 5]],
  );
  assert.deepEqual(restricted[0].sequences, [5]);
  assert.ok(restricted[0].bytes < 8192);
  assert.equal(readParts, 0);
  console.info('Passed · an item-only reader fetched one login in one page across all hidden attachments');

  // Revoke the attachment after delivery of its envelope but before the first chunk
  // arrives at the service. The independent login grant keeps this vault accessible.
  const part = /\/objects\/[^/]+\/\d+$/;
  const release = Promise.withResolvers();
  await reader.route(part, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    await release.promise;
    await route.continue();
  });
  const waiting = reader.waitForRequest((r) => r.method() === 'GET' && part.test(r.url()));
  await grant('Sample 1');
  await waiting;
  await click(owner.locator('strong').filter({ hasText: 'Sample 1' }).locator('xpath=../..'), 'Revoke');
  await click(dialog(owner), 'Revoke');
  await dialog(owner).waitFor({ state: 'hidden' });
  const refused = reader.waitForResponse((r) => r.request().method() === 'GET' && part.test(r.url()));
  release.resolve();
  assert.equal((await refused).status(), 403);
  await shown(reader, 'Synced');
  await restored(reader);
  assert.equal(await reader.getByRole('button', { name: /Sample 1/ }).count(), 0);
  console.info('Passed · a revoked attachment was withheld while an independent grant remained readable');

  const snapshot = ctx.backup();
  await click(owner, 'All items');
  await owner.getByRole('button', { name: /Sample 1/ }).click();
  await owner.locator('article summary').filter({ hasText: 'Trash' }).click();
  await click(owner, 'Destroy item and its history');
  await field(dialog(owner), 'Destruction code').fill(destroy);
  await dialog(owner).getByRole('checkbox').click();
  await click(dialog(owner), 'Destroy permanently');
  await dialog(owner).waitFor({ state: 'hidden' });
  const stored = 'SELECT count(*) FROM vault_chunks';
  assert.equal(sql(stored), '7');
  await owner.close();
  await reader.close();
  await ctx.recover(snapshot, (before) => assert.equal(before(stored), '10'));
  assert.equal(sql(stored), '7');
  assert.equal(sql('SELECT count(*) FROM vault_objects'), '2');
  console.info('Passed · erasure and snapshot replay removed only the selected attachment');
});

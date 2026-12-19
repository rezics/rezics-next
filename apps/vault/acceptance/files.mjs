import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { account, click, dialog, field, onboard, pair, pass, restored, save, shown, title, unlock } from './actors.mjs';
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
  await owner.goto(url);
  await onboard(owner);
  // Attachment bytes are encoded in the record, then the sealed payload is encoded for sync.
  const files = [768, 768, 1536].map((kib, index) => ({
    name: 'Sample ' + (index + 1),
    buffer: randomBytes(kib * 1024),
  }));
  for (const { name, buffer } of files) {
    await click(owner, 'New item');
    const form = dialog(owner);
    await form
      .locator('select')
      .filter({ has: owner.locator('option[value="attachment"]') })
      .selectOption('attachment');
    await field(form, 'Title').fill(name);
    await field(form, 'Attach file').setInputFiles({
      name: name + '.bin',
      mimeType: 'application/octet-stream',
      buffer,
    });
    await click(form, 'Save');
    await owner.getByRole('heading', { name, exact: true }).waitFor();
  }
  await save(owner, title);
  await click(owner, 'Settings');
  const echoed = downloads(owner);
  await pair(owner, ctx, account);
  await shown(owner, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '5');
  assert.deepEqual(await echoed(), [], 'Writer downloaded the history it just uploaded');
  await owner.context().setOffline(true);
  await owner.reload();
  await unlock(owner);
  await restored(owner);
  await click(owner, 'Settings');
  const downloading = owner.waitForEvent('download');
  await click(owner, 'Export backup');
  const archive = JSON.parse(readFileSync(await (await downloading).path(), 'utf8'));
  const [copy] = JSON.parse(archive.payload).replicas;
  assert.equal(copy.cursor, 5);
  assert.equal(copy.directory.head, 5);
  assert.equal(copy.pending.length, 0);
  assert.deepEqual(
    copy.commits.map(({ id, seq, actor, device, recorded }) => [id, seq, actor, device, recorded]),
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
  await peer.goto(url);
  await pair(peer, ctx, account);
  await unlock(peer);
  await peer.getByRole('button', { name: /Sample 1/ }).waitFor();
  await shown(peer, 'Synced');
  const pages = await received();
  const limit = 2 * 1024 * 1024;
  assert.deepEqual(
    pages.map((page) => page.range),
    [
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 5],
    ],
  );
  assert.deepEqual(
    pages.map((page) => page.sequences),
    [[1, 2], [3], [4], [5]],
  );
  assert.deepEqual(
    pages.map((page) => page.bytes > limit),
    [false, false, true, false],
  );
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
  console.info(
    'Passed · mobile download recovered three attachments byte for byte across pages of ' +
      pages.map((page) => page.bytes).join(', ') +
      ' bytes',
  );

  const reader = await browser.newPage();
  await reader.goto(url);
  await field(reader, 'New master password').fill(pass);
  await field(reader, 'Repeat master password').fill(pass);
  await click(reader, 'Create a local profile');
  await click(reader, 'I saved the code');
  await click(reader, 'Settings');
  await pair(reader, ctx, 'reader@example.invalid');
  await shown(reader, 'Synced');
  await click(reader, 'Settings');
  const shared = downloads(reader);

  await click(owner, 'Settings');
  await click(owner, 'Access and activity');
  await field(owner, 'Recipient profile ID').fill(
    sql("SELECT id FROM vault_profiles WHERE account='reader@example.invalid'"),
  );
  await owner
    .locator('select')
    .filter({ has: owner.locator('option', { hasText: 'Entire vault' }) })
    .selectOption({ label: title });
  await click(owner, 'Review access');
  await dialog(owner).getByRole('checkbox').click();
  await click(dialog(owner), 'Grant access');
  await dialog(owner).waitFor({ state: 'hidden' });
  await restored(reader);
  const restricted = await shared();
  assert.deepEqual(
    restricted.map((page) => page.range),
    [[0, 5]],
  );
  assert.deepEqual(restricted[0].sequences, [5]);
  assert.ok(restricted[0].bytes < 8192);
  console.info('Passed · an item-only reader fetched one login in one page across all hidden attachments');
});

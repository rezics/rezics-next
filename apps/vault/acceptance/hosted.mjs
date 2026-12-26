import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { account, button, click, onboard, pair, restored, save, shown, title } from './actors.mjs';
import { fixture } from './fixture.mjs';

await fixture(async (ctx) => {
  const { grants, submit, open, sessions } = ctx.access;
  const device = randomUUID();
  const proofKey = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const verifier = Buffer.from(await crypto.subtle.exportKey('raw', proofKey.publicKey)).toString('base64');
  const hash = (s) => createHash('sha256').update(s).digest('base64');
  const signed = async (method, path, body, token) => {
    const nonce = randomUUID(),
      time = Date.now();
    const target = JSON.stringify([
      'rezics-vault-commit-v1',
      'request',
      device,
      method,
      '/v1/' + path,
      hash(JSON.stringify(body ?? null)),
    ]);
    const message = JSON.stringify([
      'rezics-vault-session-v1',
      verifier,
      token ? hash(token) : null,
      target,
      nonce,
      time,
    ]);
    const proof = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      proofKey.privateKey,
      Buffer.from(message),
    );
    return {
      'X-Vault-Device': device,
      'X-Vault-Installation': verifier,
      'X-Vault-Session-Proof': [time, nonce, Buffer.from(proof).toString('base64')].join('.'),
    };
  };
  const login = async (step, body) =>
    fetch(ctx.sync + '/v1/login/' + step, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await signed('POST', 'login/' + step, body)) },
      body: JSON.stringify(body),
    });
  const start = async () => (await login('start', { domain: 'independent' })).json();
  const redeem = ({ ticket }, delegation) => login('finish', { ticket, delegation });
  const get = async (token, path = 'sync', proof) =>
    fetch(ctx.sync + '/v1/' + path, {
      headers: { Authorization: 'Bearer ' + token, ...(proof ?? (await signed('GET', path, undefined, token))) },
      signal: AbortSignal.timeout(16000),
    });
  async function stream(token) {
    const response = await get(token, 'events');
    assert.equal(response.status, 200);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    assert.match((await reader.read()).value, /data: changed/);
    return reader;
  }

  const stale = await start();
  assert.equal(stale.url, ctx.url + '/auth/vault');
  assert.equal((await submit(account, stale.code)).status, 401);
  assert.equal((await (await redeem(stale)).json()).pending, true);
  grants.set(account, randomUUID());
  assert.equal((await submit(account, stale.code, 'old-browser-grant')).status, 401);
  await ctx.approve(account, stale.code);
  grants.set(account, randomUUID());
  assert.equal((await redeem(stale)).status, 401);
  assert.equal(ctx.sql('SELECT count(*) FROM vault_sessions'), '0');

  const current = await start();
  await ctx.approve(account, current.code);
  const grant = grants.get(account);
  grants.set(account, 503);
  assert.equal((await redeem(current)).status, 503);
  grants.set(account, grant);
  const attempts = await Promise.all([redeem(current), redeem(current)]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 410]);
  const { token } = await attempts.find((r) => r.ok).json();

  const page = await ctx.browser.newPage();
  await page.goto(ctx.url);
  await onboard(page);
  await click(page, 'Settings');
  await pair(page, ctx, account);
  await shown(page, 'Synced');
  await click(page, 'Settings');
  const proof = await signed('GET', 'sync', undefined, token);
  assert.equal((await get(token, 'sync', { 'X-Vault-Device': device })).status, 401);
  assert.equal((await get(token, 'profile', proof)).status, 401);
  const { profile } = await (await get(token, 'sync', proof)).json();
  assert.equal((await get(token, 'sync', proof)).status, 401);
  assert.equal(profile.account, account);

  // Start at a signed-in Web shell. Keep Account and Access approvals real
  // through Sync, with only the Web session and its same-origin POST simulated.
  const hosted = async () => {
    const managed = await ctx.browser.newPage({ serviceWorkers: 'block' });
    await managed.route(ctx.url + '/', async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace('</head>', `<meta name="vault-sync" content="${ctx.sync}"></head>`);
      await route.fulfill({ response, body: html });
    });
    await managed.route(ctx.url + '/auth/session', (route) => route.fulfill({ json: { account, csrf: 'fixture' } }));
    await managed.route(ctx.url + '/auth/vault', async (route) => {
      const form = new URLSearchParams(route.request().postData());
      assert.equal(form.get('csrf_token'), 'fixture');
      assert.equal(form.get('account'), account);
      await ctx.approve(account, form.get('code'));
      await route.fulfill({ json: { approved: true } });
    });
    await managed.goto(ctx.url);
    await button(managed, 'New item').waitFor();
    return managed;
  };
  const personal = await hosted();
  await save(personal, title);
  await shown(personal, 'Synced');
  const replacement = await hosted();
  await restored(replacement);
  await click(replacement, 'Settings');
  await click(replacement, 'Save destruction code');
  await click(replacement, 'Reveal code');
  await shown(replacement, 'Use the device that created this vault or a saved copy of its destruction code.');
  await replacement.keyboard.press('Escape');
  await click(replacement, 'Open independent vaults');
  await click(replacement, 'Connect this browser');
  await button(replacement, 'Unlock').waitFor();
  assert.equal(await button(replacement, 'New item').count(), 0);
  assert.equal(ctx.sql("SELECT count(*) FROM vault_profiles WHERE account='" + account + "'"), '2');
  assert.equal(ctx.sql('SELECT count(*) FROM vault_managed_keys'), '1');
  assert.equal(ctx.sql('SELECT count(*) FROM vault_managed_releases'), '2');
  assert.equal(
    (await get(token, 'people/' + ctx.sql("SELECT id FROM vault_profiles WHERE domain='managed'"))).status,
    403,
  );
  await Promise.all([personal.close(), replacement.close()]);

  // The recovery journey exercises takeover itself. Start at an already completed
  // transfer so we can change the two independent grants while a stream is open.
  const contact = 'contact@example.invalid';
  const peer = randomUUID();
  const delegation = randomUUID();
  ctx.sql(`
    INSERT INTO vault_profiles VALUES ('${peer}','${contact}','independent','public','signing',gen_random_uuid(),'wrapped','recovery','verifier');
    INSERT INTO vault_emergency(id,owner,contact,role,delay,status,requested,deadline)
      VALUES ('${delegation}','${profile.id}','${peer}','takeover',7,'granted',now()-interval '8 days',now()-interval '1 day');
    INSERT INTO vault_takeovers(emergency,completed) VALUES ('${delegation}',now());
  `);
  async function delegate() {
    const pending = await start();
    await ctx.approve(contact, pending.code);
    return redeem(pending, delegation);
  }
  const first = await (await delegate()).json();
  const changes = await stream(first.token);
  grants.delete(contact);
  await save(page, title);
  await shown(page, 'Synced');
  assert.equal((await changes.read()).done, true);
  await page.close();
  grants.set(contact, randomUUID());
  assert.equal((await get(first.token)).status, 401);
  const second = await (await delegate()).json();
  const delegated = await (await get(second.token)).json();
  assert.equal(delegated.profile.id, profile.id);
  assert.equal(delegated.profile.account, contact);

  for (const unavailable of [503, 401, null]) {
    grants.set(account, unavailable);
    assert.equal((await get(token)).status, 503);
  }
  grants.set(account, grant);
  const idle = await stream(second.token);
  grants.delete(account);
  assert.equal((await delegate()).status, 401);
  assert.equal((await get(token)).status, 401);
  grants.set(account, randomUUID());
  assert.equal((await get(token, 'events')).status, 401);
  assert.equal((await get(second.token)).status, 401);
  assert.equal((await idle.read()).done, true);
  const fresh = await start();
  await ctx.approve(account, fresh.code);
  const renewed = await (await redeem(fresh)).json();
  assert.equal((await get(renewed.token)).status, 200);
  console.info('Passed · hosted pairing, outage retry, grant replacement and delegated stream closure');

  const generation = grants.get(account);
  for (const revoke of ['account', 'product']) {
    const session = open(account);
    const connected = await start();
    const waiting = await start();
    await submit(account, connected.code, generation, session);
    await submit(account, waiting.code, generation, session);
    const { token } = await (await redeem(connected)).json();
    const feed = await stream(token);
    if (revoke === 'account') {
      sessions.delete(session);
      assert.equal((await redeem(waiting)).status, 401);
      assert.equal((await submit(account, (await start()).code, generation, session)).status, 401);
    } else {
      assert.equal((await submit(account, undefined, generation, session)).status, 200);
      assert.equal((await redeem(waiting)).status, 410);
      assert.equal(sessions.get(session), account);
    }
    assert.equal((await get(token)).status, 401);
    assert.equal((await get(renewed.token)).status, 200);
    assert.equal((await feed.read()).done, true);
  }
  console.info('Passed · native revocation and product sign-out close only their own approvals and streams');

  // Signal while the service is awaiting Access. Its stream must close while
  // the pending ticket exchange still owns the writer lease and pairing pool.
  const pending = await start();
  await ctx.approve(account, pending.code);
  const live = await stream(renewed.token);
  const latest = grants.get(account);
  let stopping;
  grants.set(account, async () => {
    stopping = ctx.stopService();
    const { done } = await live.read();
    return done ? latest : null;
  });
  const completing = await redeem(pending);
  assert.equal(completing.status, 200);
  const paired = await completing.json();
  assert.equal(await stopping, 0);
  grants.set(account, latest);
  await ctx.startService();
  assert.equal((await get(paired.token)).status, 200);
  console.info('Passed · shutdown completed an admitted pairing before writer handover');
});

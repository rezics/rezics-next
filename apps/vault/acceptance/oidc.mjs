import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { join } from 'node:path';
import { Provider } from 'oidc-provider';
import { account, button, click, field, onboard, restored, save, shown, title, unlock } from './actors.mjs';
import { fixture } from './fixture.mjs';

function localTls(workspace, env) {
  const openssl = (args, input) => execFileSync('openssl', args, { cwd: workspace, env, input, stdio: 'pipe' });
  const keyArgs = ['-newkey', 'rsa:2048', '-nodes', '-sha256'];
  openssl([
    'req',
    '-x509',
    ...keyArgs,
    '-days',
    '1',
    '-subj',
    '/CN=Vault fixture CA',
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-keyout',
    'ca.key',
    '-out',
    'ca.pem',
  ]);
  const csr = openssl(['req', '-new', ...keyArgs, '-subj', '/CN=localhost', '-keyout', 'localhost.key']);
  writeFileSync(
    join(workspace, 'localhost.ext'),
    'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n',
  );
  const cert = openssl(
    [
      'x509',
      '-req',
      '-CA',
      'ca.pem',
      '-CAkey',
      'ca.key',
      '-set_serial',
      '1',
      '-days',
      '1',
      '-sha256',
      '-extfile',
      'localhost.ext',
    ],
    csr,
  );
  const publicKey = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
  return {
    tls: { cert, key: readFileSync(join(workspace, 'localhost.key')) },
    ca: join(workspace, 'ca.pem'),
    pin: createHash('sha256').update(publicKey).digest('base64'),
  };
}

function proxyApproval(sync, req, res) {
  if (!/^\/v1\/login\/(?:approve|callback)(?:\?|$)/.test(req.url)) return res.writeHead(404).end();
  const upstream = request(sync, { method: req.method, path: req.url, headers: req.headers }, (reply) => {
    res.writeHead(reply.statusCode, reply.headers);
    reply.pipe(res);
  });
  upstream.on('error', () => res.writeHead(502).end());
  req.pipe(upstream);
}

async function startAuthority({ workspace, env, key, sync }) {
  const { tls, ca, pin } = localTls(workspace, env);
  const server = createServer(tls);
  async function close() {
    if (!server.listening) return;
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = server.address().port;
    // Separate hosts keep Vault's approval cookie out of the issuer's requests.
    const issuer = 'https://127.0.0.1:' + port;
    const approval = 'https://localhost:' + port;
    const redirect = approval + '/v1/login/callback';
    const client = 'vault-acceptance';
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const provider = new Provider(issuer, {
      clients: [
        {
          client_id: client,
          client_secret: key,
          redirect_uris: [redirect],
          response_types: ['code'],
          grant_types: ['authorization_code'],
          token_endpoint_auth_method: 'client_secret_basic',
        },
      ],
      jwks: { keys: [{ ...privateKey.export({ format: 'jwk' }), alg: 'RS256', use: 'sig', kid: 'fixture' }] },
      cookies: { keys: [randomBytes(32).toString('base64url')] },
      async findAccount(_ctx, sub) {
        if (sub === account) return { accountId: sub, claims: async () => ({ sub }) };
      },
    });
    // Keep the provider's development login and consent forms entirely local, including fonts.
    provider.use(async (ctx, next) => {
      ctx.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      await next();
    });
    const handle = provider.callback();
    server.on('request', (req, res) => {
      if (req.headers.host === 'localhost:' + port) return proxyApproval(sync, req, res);
      if (req.headers.host === '127.0.0.1:' + port) return handle(req, res);
      res.writeHead(404).end();
    });
    return {
      issuer,
      approval,
      close,
      env: {
        VAULT_ISSUER: issuer,
        VAULT_CLIENT_ID: client,
        VAULT_CLIENT_SECRET: key,
        VAULT_REDIRECT_URI: redirect,
        NODE_EXTRA_CA_CERTS: ca,
      },
      browserOptions: { args: ['--ignore-certificate-errors-spki-list=' + pin] },
    };
  } catch (error) {
    await close();
    throw error;
  }
}

async function signIn(page, { sync, authority }) {
  await field(page, 'Vault server URL').fill(sync);
  await click(page, 'Continue');
  await button(page, 'Continue in browser').waitFor();
  const code = await page.getByText(/^[A-F0-9]{12}$/).innerText();
  const opened = page.context().waitForEvent('page');
  await click(page, 'Continue in browser');
  const tab = await opened;
  await shown(tab, 'Connect a device');
  assert.equal(tab.url(), authority.approval + '/v1/login/approve');
  await field(tab, 'Device code').fill(code.toLowerCase().match(/.{4}/g).join(' '));
  await click(tab, 'Continue to sign in');
  await button(tab, 'Sign-in').waitFor();
  assert.equal(new URL(tab.url()).origin, authority.issuer);
  return tab;
}

async function approve(page, ctx) {
  const tab = await signIn(page, ctx);
  await tab.locator('input[name="login"]').fill(account);
  await tab.locator('input[name="password"]').fill(randomBytes(24).toString('hex'));
  await click(tab, 'Sign-in');
  await click(tab, 'Continue');
  await shown(tab, 'Device approved');
  assert.equal(new URL(tab.url()).origin, ctx.authority.approval);
  await tab.close();
  await page.bringToFront();
}

await fixture(async (ctx) => {
  const { browser, url, sql, authority } = ctx;
  const page = await browser.newPage();
  page.context().setDefaultTimeout(15000);
  await page.goto(url);
  await onboard(page);
  await save(page, title);
  await click(page, 'Settings');
  await click(page, 'Connect to a server');

  const denied = await signIn(page, ctx);
  await denied.getByRole('link', { name: /Cancel/ }).click();
  await shown(denied, 'Approval canceled');
  await denied.close();
  await page.bringToFront();
  await button(page, 'Start again').waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_pairing'), '0');
  assert.equal(sql('SELECT count(*) FROM vault_sessions'), '0');
  console.info('Canceled · identity provider denied approval and the app offered a fresh code');

  await click(page, 'Start again');
  await approve(page, ctx);
  await shown(page, 'Synced');
  assert.equal(sql('SELECT account FROM vault_sessions'), JSON.stringify([authority.issuer, account]));
  assert.equal(sql('SELECT count(*) FROM vault_pairing'), '0');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '2');
  console.info('Synced · approved the device through self-hosted OpenID Connect and uploaded two encrypted commits');

  const second = await browser.newPage({ viewport: { width: 390, height: 844 } });
  second.context().setDefaultTimeout(25000);
  await second.goto(url);
  await click(second, 'Connect to a server');
  // The approval was consumed before this read failed. Never exchange the ticket a second time.
  let interrupted = false;
  let repeated = false;
  second.on('request', (request) => {
    if (interrupted && new URL(request.url()).pathname === '/v1/login/finish') repeated = true;
  });
  await second.route('**/v1/profile', async (route) => {
    if (interrupted || route.request().method() !== 'GET') return route.continue();
    interrupted = true;
    await route.abort();
  });
  await approve(second, ctx);
  await unlock(second);
  await restored(second);
  await shown(second, 'Synced');
  assert.ok(interrupted);
  assert.ok(!repeated);
  assert.equal(sql('SELECT count(*) FROM vault_profiles'), '1');
  assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
  assert.equal(sql('SELECT count(*) FROM vault_sessions'), '2');
  assert.equal(sql('SELECT count(*) FROM vault_pairing'), '0');
  console.info('Resumed · second device recovered the original secret after an interrupted profile read');
}, startAuthority);

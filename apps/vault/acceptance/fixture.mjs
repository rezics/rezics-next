import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '../../..');
const app = join(root, 'apps/vault');
const server = join(root, 'services/vault');
const loopback = '127.0.0.1';
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

async function listen(listener) {
  const site = createServer(listener);
  site.listen(0, loopback);
  await once(site, 'listening');
  return site;
}

export const browserOptions = { executablePath: process.env.VAULT_CHROMIUM, headless: true };

export async function fixture(run, startAuthority, origins = [], alerts) {
  const base = join(root, '.temp');
  mkdirSync(base, { recursive: true });
  const workspace = mkdtempSync(join(base, 'vault-'));
  const data = join(workspace, 'data');
  const journal = join(workspace, 'journal');
  mkdirSync(journal, { mode: 0o700 });
  const env = {
    HOME: workspace,
    PATH: process.env.PATH,
    LC_ALL: 'C',
    PGHOST: workspace,
    PGUSER: 'fixture',
    PGDATABASE: 'postgres',
  };
  const exec = (bin, ...args) =>
    execFileSync(bin, args, { env, cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const sql = (command) => exec('psql', '-XAt', '--set=ON_ERROR_STOP=1', '-c', command).trim();
  const relayKey = randomBytes(32).toString('base64url');
  const key = randomBytes(32).toString('base64url');
  const accessKey = randomBytes(32).toString('base64url');
  const grants = new Map();
  const recoveryKey = randomBytes(32).toString('base64url');
  const authorityKey = randomBytes(32).toString('base64url');
  const sessionKey = randomBytes(32).toString('base64url');
  const sessions = new Map();
  let api,
    site,
    browser,
    authority,
    database = false;
  async function stop() {
    if (api && api.exitCode === null && api.signalCode === null) {
      const exit = once(api, 'exit');
      api.kill();
      const [code] = await exit;
      return code;
    }
  }
  try {
    exec(
      'initdb',
      '-D',
      data,
      '--auth-local=trust',
      '--auth-host=reject',
      '-U',
      'fixture',
      '--no-sync',
      '--encoding=UTF8',
    );
    exec(
      'pg_ctl',
      '-D',
      data,
      '-l',
      join(workspace, 'postgres.log'),
      '-o',
      "-c listen_addresses='' -c unix_socket_directories=" + workspace,
      '-w',
      'start',
    );
    database = true;
    site = await listen((req, res) => {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/internal/vault/session') {
        if (req.method !== 'POST' || req.headers.authorization !== 'Bearer ' + sessionKey)
          return res.writeHead(401).end();
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          const { account, session } = JSON.parse(body);
          res.writeHead(session && sessions.get(session) === account ? 204 : 403).end();
        });
        return;
      }
      if (path === '/internal/vault/access') {
        if (req.method !== 'POST' || req.headers.authorization !== 'Bearer ' + accessKey)
          return res.writeHead(401).end();
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', async () => {
          const data = JSON.parse(body);
          assert.deepEqual(Object.keys(data), ['account']);
          if (!grants.has(data.account)) return res.writeHead(403).end();
          const value = grants.get(data.account);
          const generation = typeof value === 'function' ? await value() : value;
          if (typeof generation === 'number') return res.writeHead(generation).end();
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ generation }));
        });
        return;
      }
      if (alerts && path === '/notify' && req.headers.authorization === 'Bearer ' + relayKey) {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          const event = JSON.parse(body);
          assert.equal(req.headers['idempotency-key'], event.id);
          alerts.push(event);
          res.writeHead(204).end();
        });
        return;
      }
      const asset = path === '/' ? '/index.html' : path;
      if (!/^\/(index\.html|sw\.js|assets\/[a-zA-Z0-9_.-]+)$/.test(asset)) return res.writeHead(404).end();
      try {
        const body = readFileSync(join(app, 'dist', asset));
        res.setHeader('Content-Type', types[extname(asset)] ?? 'application/octet-stream');
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    const url = 'http://' + loopback + ':' + site.address().port;
    const reserved = await listen();
    const port = String(reserved.address().port);
    await new Promise((resolve) => reserved.close(resolve));
    const sync = 'http://' + loopback + ':' + port;
    if (startAuthority) authority = await startAuthority({ workspace, sync, key, env });
    const apiEnv = () => ({
      ...env,
      VAULT_HOST: loopback,
      PORT: port,
      VAULT_ORIGINS: [url, ...origins].join(','),
      ...(authority?.env ?? {
        VAULT_WEBSITE: url,
        VAULT_PAIRING_SECRET: key,
        VAULT_ACCESS_ORIGIN: url,
        VAULT_ACCESS_SECRET: accessKey,
        VAULT_SESSION_ORIGIN: url,
        VAULT_SESSION_SECRET: sessionKey,
        VAULT_RECOVERY_KEY: recoveryKey,
        VAULT_AUTHORITY_KEY: authorityKey,
      }),
      ...(alerts ? { VAULT_ALERT_URL: url + '/notify', VAULT_ALERT_SECRET: relayKey } : {}),
      VAULT_JOURNAL: journal,
      DATABASE_URL: 'postgresql://fixture@localhost/' + env.PGDATABASE + '?host=' + encodeURIComponent(workspace),
    });
    async function start() {
      api = spawn('bun', [join(server, 'src/server.ts')], {
        cwd: workspace,
        env: apiEnv(),
        stdio: ['ignore', 'ignore', 'inherit'],
      });
      for (let tries = 0; tries < 100; tries++) {
        if (api.exitCode !== null || api.signalCode !== null) throw Error('Vault API exited before readiness.');
        if ((await fetch(sync + '/health').catch(() => null))?.ok) return;
        await sleep(100);
      }
      throw Error('Vault API did not become ready.');
    }
    await start();
    console.info('Ready · private PostgreSQL and Vault HTTP service');
    browser = await chromium.launch({ ...browserOptions, ...authority?.browserOptions });
    function open(account) {
      const id = randomUUID();
      sessions.set(id, account);
      return id;
    }
    const submit = (account, code, generation = grants.get(account) ?? 'missing', session = open(account)) =>
      fetch(sync + '/v1/login/' + (code ? 'approve' : 'disconnect'), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ account, code, generation, session }),
      });
    const approve = async (account, code) => {
      if (!grants.has(account)) grants.set(account, randomUUID());
      const result = await submit(account, code);
      assert.equal(result.status, 200);
      assert.equal((await result.json()).approved, true);
    };
    function backup() {
      return exec(join(server, 'scripts/backup.sh'), 'postgres', workspace).trim();
    }
    async function recover(snapshot, inspect) {
      await stop();
      exec('createdb', 'recovered');
      env.PGDATABASE = 'recovered';
      exec(
        'pg_restore',
        '--no-owner',
        '--no-acl',
        '--single-transaction',
        '--exit-on-error',
        '-d',
        env.PGDATABASE,
        join(snapshot, 'vault.dump'),
      );
      if (inspect) inspect(sql);
      else {
        // Prove this snapshot still contains the item and sharing grant before replay.
        assert.equal(sql('SELECT count(*) FROM vault_erasures'), '0');
        assert.equal(sql('SELECT count(*) FROM vault_grants'), '2');
        assert.equal(
          sql('SELECT count(*) FROM vault_revisions WHERE is_head AND ciphertext IS NOT NULL AND vault<>item'),
          '1',
        );
      }
      assert.equal(sql('SELECT count(*) FROM vault_sessions'), '0');
      assert.equal(sql('SELECT count(*) FROM vault_emergency_alerts'), '0');
      assert.equal(sql('SELECT count(*) FROM vault_recovery_requests'), '0');
      const result = execFileSync('bun', [join(server, 'src/server.ts')], {
        cwd: workspace,
        env: { ...apiEnv(), VAULT_RECOVER: '1' },
        encoding: 'utf8',
      });
      assert.ok(result.includes('Erasure replay complete'));
      await start();
    }
    await run({
      browser,
      workspace,
      url,
      sync,
      approve: authority ? undefined : approve,
      access: authority ? undefined : { grants, submit, sessions, open },
      sql,
      backup,
      recover,
      stopService: stop,
      startService: start,
      authority,
    });
  } finally {
    try {
      await browser?.close();
    } finally {
      site?.close();
      try {
        await stop();
        await authority?.close();
      } finally {
        if (database) exec('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop');
        rmSync(workspace, { recursive: true, force: true });
      }
    }
  }
}

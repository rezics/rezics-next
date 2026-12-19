import { expect } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Remote } from '../../../../packages/vault/src/sync.ts';
import { testDatabase } from '../../../../services/auth/scripts/database.ts';
import { freePort } from './dev-server.ts';

/** Bind Website to a disposable service. Start it only for the account approval journey. */
export async function vaultBindings() {
  return {
    VAULT_ORIGIN: 'http://127.0.0.1:' + (await freePort()),
    VAULT_PAIRING_SECRET: randomBytes(32).toString('base64url'),
  };
}

export async function checkVaultAccount(
  bindings: Awaited<ReturnType<typeof vaultBindings>>,
  directory: string,
  site: string,
  account: string,
  signIn: (id: string, path: string) => Promise<{ session: string }>,
) {
  const journal = join(directory, 'journal');
  await mkdir(journal, { mode: 0o700 });
  const db = testDatabase();
  const origin = bindings.VAULT_ORIGIN;
  let service: ReturnType<typeof Bun.spawn> | undefined;
  try {
    service = Bun.spawn([process.execPath, join(import.meta.dir, '../../../../services/vault/src/server.ts')], {
      cwd: directory,
      env: {
        PATH: process.env.PATH,
        HOME: directory,
        PORT: new URL(origin).port,
        VAULT_HOST: '127.0.0.1',
        VAULT_WEBSITE: site,
        VAULT_PAIRING_SECRET: bindings.VAULT_PAIRING_SECRET,
        VAULT_JOURNAL: journal,
        DATABASE_URL: db.url,
      },
      stdout: 'ignore',
      stderr: 'inherit',
    });
    for (let tries = 0; ; tries++) {
      if (service.exitCode !== null || tries >= 100) throw Error('Vault API did not start.');
      if ((await fetch(origin + '/health').catch(() => null))?.ok) break;
      await Bun.sleep(100);
    }
    const device = new Remote(origin, randomUUID());
    const { url, code, ticket } = await device.request<{ url: string; code: string; ticket: string }>(
      '/login/start',
      'POST',
      {},
    );
    expect(url).toBe(site + '/auth/vault');
    const redirect = await fetch(url, { redirect: 'manual' });
    expect(redirect.status).toBe(303);
    const target = new URL(redirect.headers.get('location')!, site);
    expect(target.origin + target.pathname).toBe(site + '/auth/sign-in');
    expect(target.searchParams.get('return_to')).toBe('/auth/vault');
    const { session } = await signIn(account, target.searchParams.get('return_to')!);
    const form = await fetch(url, { headers: { cookie: session }, redirect: 'manual' });
    expect(form.status).toBe(200);
    expect(form.headers.get('referrer-policy')).toBe('same-origin');
    expect(form.headers.get('cache-control')).toContain('no-store');
    const html = await form.text();
    // Use boolean comparisons to keep page and token values out of diagnostics.
    expect(html.includes(account) && html.includes(origin)).toBe(true);
    expect(html.includes(bindings.VAULT_PAIRING_SECRET)).toBe(false);
    expect(html.includes('switch_account=1&amp;return_to=%2Fauth%2Fvault')).toBe(true);
    const csrf = /name="csrf_token"[^>]*value="([A-Za-z0-9_-]{22})"/.exec(html)?.[1];
    if (!csrf) throw Error('Missing device approval form token.');
    const submit = (value: string, token = csrf) =>
      fetch(url, {
        method: 'POST',
        headers: { cookie: session, origin: site },
        redirect: 'manual',
        body: new URLSearchParams({ code: value, csrf_token: token }),
      });
    const finish = () => device.request<{ pending?: boolean; account?: string }>('/login/finish', 'POST', { ticket });
    expect((await submit(code, '')).status).toBe(403);
    expect((await submit('mistyped')).status).toBe(400);
    expect((await finish()).pending).toBe(true);
    const approved = await submit(code.toLowerCase().match(/.{4}/g)!.join('-'));
    if (approved.status === 503) {
      const pending = (await finish()).pending === true;
      throw Error(pending ? 'Vault did not receive approval.' : 'Website lost the approval response.');
    }
    expect(approved.status).toBe(200);
    expect((await approved.text()).includes('Device approved')).toBe(true);
    expect((await finish()).account).toBe(account);
    expect((await submit(code)).status).toBe(400);
  } finally {
    try {
      if (service) {
        service.kill();
        await service.exited;
      }
    } finally {
      db.close();
    }
  }
}

import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

test('reads the Library through the headless Launcher and revokes on explicit request', async () => {
  const scratch = resolve(import.meta.dir, '../.temp');
  await mkdir(scratch, { recursive: true });
  const directory = await mkdtemp(join(scratch, 'device-authorization-'));
  const script = resolve(import.meta.dir, 'host.ts');
  const query = join(directory, 'query.json');
  const privateCode = 'launcher_private_device_code_example';
  const token = 'signed.fixture.bearer';
  const scopes = 'library_entry:list progress_session:list';
  const calls: { path: string; form?: Record<string, string>; authorization?: string | null }[] = [];
  const fixture = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === '/v1/libraryEntries' && request.method === 'GET') {
        const authorization = request.headers.get('authorization');
        calls.push({ path: url.pathname, authorization });
        return authorization === `Bearer ${token}`
          ? Response.json({ libraryEntries: [], next: null })
          : new Response(null, { status: 401 });
      }
      if (request.method !== 'POST') return new Response(null, { status: 404 });
      const form = Object.fromEntries(new URLSearchParams(await request.text()));
      calls.push({ path: url.pathname, form });
      switch (url.pathname) {
        case '/device_authorization':
          return Response.json({
            device_code: privateCode,
            user_code: 'TWM6-WYX8',
            verification_uri: new URL('/device', server.url).href,
            expires_in: 30,
            interval: 1,
          });
        case '/token':
          return Response.json({ access_token: token, token_type: 'Bearer', expires_in: 300, scope: scopes });
        case '/revoke':
          return new Response(null, { status: 200 });
        default:
          return new Response(null, { status: 404 });
      }
    },
  });
  try {
    await writeFile(query, JSON.stringify({ kind: 'video-games' }));
    const child = Bun.spawn(
      [process.execPath, script, '--data-dir', join(directory, 'profile'), 'read-library-device', query, '--revoke'],
      {
        env: {
          ...process.env,
          REZICS_AUTH_URL: fixture.url.origin,
          REZICS_CATALOG_URL: fixture.url.origin,
        },
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
        signal: AbortSignal.timeout(8_000),
      },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(code, stderr).toBe(0);
    expect(JSON.parse(stdout)).toEqual({ status: 'ready', entries: [], next: null });
    expect(stderr).toContain(`${fixture.url.origin}/device`);
    expect(stderr).toContain('TWM6-WYX8');
    expect(stdout + stderr).not.toContain(privateCode);
    expect(stdout + stderr).not.toContain(token);
    expect(calls).toEqual([
      {
        path: '/device_authorization',
        form: { client_id: 'rezics-launcher', resource: 'https://api.rezics.test', scope: scopes },
      },
      {
        path: '/token',
        form: {
          client_id: 'rezics-launcher',
          resource: 'https://api.rezics.test',
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          device_code: privateCode,
        },
      },
      { path: '/v1/libraryEntries', authorization: `Bearer ${token}` },
      {
        path: '/revoke',
        form: {
          client_id: 'rezics-launcher',
          resource: 'https://api.rezics.test',
          token,
          token_type_hint: 'access_token',
        },
      },
    ]);
  } finally {
    await fixture.stop(true);
    await rm(directory, { force: true, recursive: true });
  }
}, 10_000);

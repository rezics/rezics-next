import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { prebuiltSitemapFixtureEnv, releaseWebOutputEnv } from '../scripts/bundled-web-startup';

const staged = {
  REZICS_TEST_RUNTIME: '1',
  NATIVE_WEB_BUNDLED_CLIENT: '1',
  [releaseWebOutputEnv]: '/private/compiled-web',
  NATIVE_WEB_PREVIEW_ROOT: '/private/compiled-web',
};

async function configuration(env: NodeJS.ProcessEnv) {
  const child = Bun.spawn(
    [
      process.execPath,
      '-e',
      `
      import config from './cloudflare.config.ts';
      console.log(JSON.stringify({
        entrypoint: config.worker.entrypoint,
        token: config.worker.env.NATIVE_WEB_SITEMAP_EXPORT_TOKEN,
        bucket: config.worker.env.SITEMAPS,
      }));
    `,
    ],
    { cwd: fileURLToPath(new URL('..', import.meta.url)), env, stdout: 'pipe', stderr: 'pipe' },
  );
  const [output, error, code] = await Promise.all([child.stdout.text(), child.stderr.text(), child.exited]);
  expect(error).toBe('');
  expect(code).toBe(0);
  return JSON.parse(output);
}

test('the isolated sitemap prebuild keeps the native exporter and declares its preview-time token as a secret', async () => {
  expect(await configuration({ ...staged, [prebuiltSitemapFixtureEnv]: '1' })).toEqual({
    entrypoint: './tests/native/sitemap-export-worker.ts',
    token: { type: 'secret' },
    bucket: { type: 'r2', name: 'rezics-sitemaps', dev: { remote: false } },
  });
});

test('ordinary Web and general prebuild keep the standard Worker', async () => {
  for (const env of [
    { [prebuiltSitemapFixtureEnv]: '1', NATIVE_WEB_SITEMAP_EXPORT_TOKEN: 'test-only' },
    staged,
    { ...staged, NATIVE_WEB_PREVIEW_ROOT: '/other', [prebuiltSitemapFixtureEnv]: '1' },
  ]) {
    const configured = await configuration(env);
    expect(configured.entrypoint).toBe('./src/server.ts');
    expect(configured.token).toBeUndefined();
  }
});

test('the existing inline native exporter keeps its fixture token', async () => {
  const configured = await configuration({
    REZICS_TEST_RUNTIME: '1',
    WEB_TEST_STATE_INSTANCE_DIR: '/private/native-state',
    NATIVE_WEB_SITEMAP_EXPORT_TOKEN: 'fixture-token',
  });
  expect(configured.entrypoint).toBe('./tests/native/sitemap-export-worker.ts');
  expect(configured.token).toEqual({ type: 'text', value: 'fixture-token' });
});

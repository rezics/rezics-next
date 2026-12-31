import { expect, test } from 'bun:test';

async function storageBindings(local: boolean, hosted = false) {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'development' };
  env.REZICS_HOSTED_WEB_BUILD = hosted ? '1' : '0';
  delete env.WEBSITE_CONFIGURATION_FILE;
  delete env.LOCAL_MEDIA_ORIGIN;
  delete env.LOCAL_MEDIA_TOKEN;
  delete env.INTERACTIVE_RENDERER_ORIGIN;
  if (local) {
    env.INTERACTIVE_RENDERER_ORIGIN = 'http://localhost:3000';
    env.LOCAL_MEDIA_ORIGIN = 'http://127.0.0.1:41234';
    env.LOCAL_MEDIA_TOKEN = 'private-test-transport';
  }
  const child = Bun.spawn(
    [
      'bun',
      '-e',
      `
      import configuration from './cloudflare.config.ts';
      const { MEDIA, LOCAL_MEDIA_ORIGIN, LOCAL_MEDIA_TOKEN, INTERACTIVE_RENDERER_ORIGIN } = configuration.worker.env;
      process.stdout.write(JSON.stringify({ MEDIA, LOCAL_MEDIA_ORIGIN, LOCAL_MEDIA_TOKEN, INTERACTIVE_RENDERER_ORIGIN }));
    `,
    ],
    { cwd: new URL('..', import.meta.url).pathname, env, stdout: 'pipe', stderr: 'pipe' },
  );
  const [output, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect(error).toBe('');
  expect(code).toBe(0);
  return JSON.parse(output);
}

test('hosted builds keep the private R2 binding even in a local stack shell', async () => {
  expect(await storageBindings(true, true)).toEqual({
    INTERACTIVE_RENDERER_ORIGIN: { type: 'text', value: '' },
    MEDIA: { type: 'r2', name: 'rezics-media', dev: { remote: false } },
  });
});

test('the default Worker retains R2 media storage', async () => {
  expect(await storageBindings(false)).toEqual({
    INTERACTIVE_RENDERER_ORIGIN: { type: 'text', value: '' },
    MEDIA: { type: 'r2', name: 'rezics-media', dev: { remote: false } },
  });
});

test('the local stack selects the native object origin and private credential instead of a separate R2 bucket', async () => {
  expect(await storageBindings(true)).toEqual({
    INTERACTIVE_RENDERER_ORIGIN: { type: 'text', value: 'http://localhost:3000' },
    LOCAL_MEDIA_ORIGIN: { type: 'text', value: 'http://127.0.0.1:41234' },
    LOCAL_MEDIA_TOKEN: { type: 'secret' },
  });
});

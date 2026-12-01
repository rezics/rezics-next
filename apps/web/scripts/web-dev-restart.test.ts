import { expect, test } from 'bun:test';
import type { ViteDevServer } from 'vite';
import { ownBunProcess } from '../tests/support/server-custody.ts';
import { supervisedWebRestart, webDevRestartEnv, webDevRestartExit, webDevRestartMessage } from './web-dev-restart.ts';
import { runWebStartupChild } from './web-startup.ts';

test('the Vite hook closes the replacement only after a successful full restart', async () => {
  const events: string[] = [];
  const { configureServer, closeServer } = supervisedWebRestart(async () => {
    events.push('request-replacement');
  });
  if (typeof configureServer !== 'function' || typeof closeServer !== 'function') throw new Error('Missing Vite hooks');

  const closeContext = {} as ThisParameterType<typeof closeServer>;
  let acceptReplacement = false;
  const server = {
    async restart() {
      if (acceptReplacement) await closeServer.call(closeContext, { reason: 'restart' });
    },
    async close() {
      events.push('close-server');
      await closeServer.call(closeContext, { reason: 'close' });
    },
  };
  await configureServer.call({} as ThisParameterType<typeof configureServer>, server as unknown as ViteDevServer);
  await server.restart();
  expect(events).toEqual([]);
  acceptReplacement = true;
  await server.restart();
  expect(events).toEqual(['close-server', 'request-replacement']);
});

function launchStub(source: string, superviseDevRestarts: boolean) {
  let attempts = 0;
  const exit = runWebStartupChild('node', ['-e', source], process.cwd(), {
    superviseDevRestarts,
    env: { ...process.env, [webDevRestartEnv]: '1' },
    ownChild(child) {
      attempts++;
      return ownBunProcess(child);
    },
  });
  return exit.then((status) => ({ status, attempts }));
}

test('the launcher preserves unrelated exits and strips inherited opt-in for other commands', async () => {
  expect(await launchStub(`process.exit(${webDevRestartExit})`, true)).toEqual({
    status: webDevRestartExit,
    attempts: 1,
  });
  const source = `process.exit(process.send || process.env.${webDevRestartEnv} ? 1 : 0)`;
  expect(await launchStub(source, false)).toEqual({ status: 0, attempts: 1 });
});

test('the launcher bounds restarts announced over the owned child channel', async () => {
  const announcedExit = `process.send(${JSON.stringify(webDevRestartMessage)}, () => process.exit(${webDevRestartExit}))`;
  expect(await launchStub(announcedExit, true)).toEqual({ status: webDevRestartExit, attempts: 4 });
  const unrelatedExit = `process.send(${JSON.stringify(webDevRestartMessage)}, () => process.exit(19))`;
  expect(await launchStub(unrelatedExit, true)).toEqual({ status: 19, attempts: 1 });
});

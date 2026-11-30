import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ownBunProcess, processIdentity } from '../tests/support/server-custody.ts';
import { runWebStartupChild } from './web-startup.ts';

test('live Vite keeps ordinary edits and invalid config in process and releases each accepted replacement', async () => {
  const temporary = resolve(import.meta.dir, '../../../.temp');
  await mkdir(temporary, { recursive: true });
  const root = await mkdtemp(resolve(temporary, 'web-dev-restart-'));
  const controller = new AbortController();
  const file = resolve(root, 'vite.config.mts');
  const state = resolve(root, 'listening.json');
  const plugin = resolve(import.meta.dir, 'web-dev-restart.ts');
  const version = (value: number) => `
    import { writeFileSync } from 'node:fs';
    import { supervisedWebRestart, webDevRestartEnv } from ${JSON.stringify(plugin)};
    export default { plugins: [
      process.env[webDevRestartEnv] && supervisedWebRestart(),
      { name: 'observe-live-server', configureServer(server) {
        server.httpServer.once('listening', () => writeFileSync(${JSON.stringify(state)},
          JSON.stringify({ pid: process.pid, port: server.httpServer.address().port, version: ${value} })));
      } },
    ] };
  `;
  let child: Promise<number> | undefined;
  async function until(check: () => Promise<boolean>) {
    const deadline = Date.now() + 10_000;
    while (!(await check())) {
      if (Date.now() >= deadline) throw new Error('Vite did not observe the file change');
      await Bun.sleep(40);
    }
  }
  async function replaceConfig(source: string) {
    // Let the file watcher finish its atomic-write coalescing window between successive versions.
    await Bun.sleep(250);
    await writeFile(file, source);
  }
  async function serving(value: number, previousPid?: number) {
    const until = Date.now() + 15_000;
    do {
      const data = await readFile(state, 'utf8').catch(() => '');
      if (data) {
        const current = JSON.parse(data) as { pid: number; port: number; version: number };
        if (current.version === value && current.pid !== previousPid) return current;
      }
      await Bun.sleep(40);
    } while (Date.now() < until);
    throw new Error('Timed out waiting for live Vite version ' + value);
  }
  try {
    await writeFile(file, version(1));
    const entry = resolve(root, 'sample.js');
    await writeFile(entry, 'export default "first";');
    const vite = resolve(import.meta.dir, '../node_modules/.bin/vite');
    child = runWebStartupChild(vite, ['--config', file, '--host', '127.0.0.1', '--port', '0'], root, {
      signal: controller.signal,
      superviseDevRestarts: true,
      ownChild: (process) => ownBunProcess(process),
    });
    const first = await serving(1);
    const url = `http://127.0.0.1:${first.port}/sample.js`;
    expect(await (await fetch(url)).text()).toContain('"first"');
    await writeFile(entry, 'export default "changed";');
    await until(async () => (await (await fetch(url)).text()).includes('"changed"'));
    await replaceConfig(
      'import { writeFileSync } from "node:fs"; writeFileSync("rejected", "1"); throw Error("Invalid fixture config");',
    );
    await until(() => Bun.file(resolve(root, 'rejected')).exists());
    expect(await (await fetch(url)).text()).toContain('"changed"');
    let pid = first.pid;
    for (const value of [2, 3]) {
      await replaceConfig(version(value));
      const current = await serving(value, pid);
      expect(processIdentity(pid)).toBeUndefined();
      expect(await (await fetch(`http://127.0.0.1:${current.port}/sample.js`)).text()).toContain('"changed"');
      pid = current.pid;
    }
  } finally {
    controller.abort('SIGTERM');
    try {
      if (child) expect(await child).toBe(143);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}, 60_000);

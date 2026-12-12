import diorama from '../../../examples/launcher/agent-sdk/diorama/manifest.json';
import wardrobe from '../../../examples/launcher/agent-sdk/diorama/fixture.json';
import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const host =
  process.env.REZICS_TEST_PACKAGED_HOST === '1'
    ? [resolve(import.meta.dir, '../.temp/installers/win-unpacked/rezics-launcher-host.exe')]
    : [process.execPath, resolve(import.meta.dir, 'host.ts')];

test('an MCP client can test inline code but cannot supply paths, read a profile or invoke host commands', async () => {
  const temp = resolve(import.meta.dir, '../.temp');
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'agent-mcp-'));
  const manifest = {
    schemaVersion: 1,
    id: 'nova.offline',
    name: 'Offline',
    version: '1.0.0',
    contributes: { commands: [{ id: 'check', title: 'Check', script: '() => typeof process + "/" + typeof fetch' }] },
  };
  const fixture = { checks: [{ kind: 'commands', id: 'check', expect: 'undefined/undefined' }] };
  function rpc(id: number | undefined, method: string, params?: unknown) {
    return JSON.stringify({ jsonrpc: '2.0', id, method, params });
  }
  function call(id: number, name: string, args: object) {
    return rpc(id, 'tools/call', { name, arguments: args });
  }
  const dependent = {
    ...manifest,
    dependencies: [{ id: 'nova.game', version: '^1.0.0', github: 'owner/hidden-hint' }],
  };
  const frames = [
    'broken',
    rpc(1, 'tools/list'),
    rpc(2, 'initialize', {
      protocolVersion: '2025-11-25',
      clientInfo: { name: 'test', version: '1' },
      capabilities: {},
    }),
    rpc(undefined, 'notifications/initialized'),
    rpc(3, 'tools/list'),
    call(4, 'extension_schema', {}),
    call(5, 'extension_validate', { manifest }),
    call(6, 'extension_test', { manifest, fixture }),
    call(7, 'extension_test', { manifest, fixture: { ...fixture, manifest: '../private.json' } }),
    call(8, 'extension_validate', { manifest, file: '../private.json' }),
    call(9, 'install-extension', { source: { kind: 'github', url: 'https://github.com/nova/greeter' } }),
    rpc(10, 'run', { module: '../private.js' }),
    call(11, 'extension_test', {
      manifest,
      fixture: { ...fixture, game: { name: 'Escape', executable: '../escape.exe' } },
    }),
    call(12, 'extension_validate', { manifest: { ...manifest, privateField: 'private details' } }),
    rpc(13, 'ping'),
    call(14, 'extension_test', {
      manifest,
      fixture: { ...fixture, companions: [{ id: 'nova.game', manifest: 'game.json' }] },
    }),
    call(15, 'extension_test', {
      manifest,
      fixture: { ...fixture, companions: [{ id: 'nova.game', manifest: { ...manifest, id: 'nova.game' } }] },
    }),
    call(16, 'extension_test', { manifest: dependent, fixture }),
    call(17, 'extension_test', {
      manifest: dependent,
      fixture: {
        ...fixture,
        companions: [{ id: 'nova.game', manifest: { ...manifest, id: 'nova.game', version: '2.0.0' } }],
      },
    }),
    call(18, 'extension_test', {
      manifest: dependent,
      fixture: { ...fixture, companions: [{ id: 'nova.game', manifest: { ...manifest, id: 'nova.game' } }] },
    }),
    call(19, 'extension_test', { manifest: diorama, fixture: { game: wardrobe.game, checks: wardrobe.checks } }),
  ];
  try {
    const proc = Bun.spawn([...host, '--data-dir', root, 'extension-mcp'], {
      cwd: root,
      windowsHide: true,
      stdin: Buffer.from(frames.join('\n') + '\n'),
      stdout: 'pipe',
      stderr: 'pipe',
      signal: AbortSignal.timeout(15000),
    });
    const [code, stdout, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    expect(code, stderr).toBe(0);
    expect(stdout).not.toContain(root);
    expect(stdout).not.toContain('private');
    const replies = stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(replies).toHaveLength(20);
    expect(replies[0].error.code).toBe(-32700);
    expect(replies[1].error.code).toBe(-32002);
    expect(replies[2].result.protocolVersion).toBe('2025-11-25');
    expect(replies[3].result.tools.map((item: { name: string }) => item.name)).toEqual([
      'extension_schema',
      'extension_validate',
      'extension_test',
    ]);
    expect(JSON.parse(replies[4].result.content[0].text).properties.schemaVersion.const).toBe(1);
    expect(replies[5].result.isError).toBe(false);
    expect(JSON.parse(replies[6].result.content[0].text).checks[0]).toEqual({
      kind: 'commands',
      id: 'nova.offline/check',
      passed: true,
    });
    expect(replies[7].result.isError).toBe(true);
    expect(replies[8].error.code).toBe(-32602);
    expect(replies[9].error.code).toBe(-32602);
    expect(replies[10].error.code).toBe(-32601);
    expect(replies[11].result.isError).toBe(true);
    expect(replies[12].result.isError).toBe(true);
    expect(replies[13].result).toEqual({});
    expect(replies[14].result.isError).toBe(true);
    expect(replies[15].result.isError).toBe(false);
    for (const [id, status] of [
      [16, 'missing'],
      [17, 'incompatible'],
      [18, 'ready'],
    ] as const) {
      const { result } = replies[id];
      expect(result.isError).toBe(status !== 'ready');
      expect(result.content[0].text).not.toContain('hidden-hint');
      expect(JSON.parse(result.content[0].text).dependencyPlan).toMatchObject({
        blocked: status !== 'ready',
        dependencies: [{ status, id: 'nova.game', version: '^1.0.0' }],
      });
    }
    expect(replies[19].result.isError).toBe(false);
    expect(JSON.parse(replies[19].result.content[0].text).checks[0]).toEqual({
      kind: 'resources',
      id: 'example.diorama/wardrobe',
      passed: true,
    });
    expect(replies[19].result.content[0].text).not.toContain('config/diorama');
    expect(await readdir(root)).toEqual(['.temp']);
    expect(await readdir(join(root, '.temp'))).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 20000);

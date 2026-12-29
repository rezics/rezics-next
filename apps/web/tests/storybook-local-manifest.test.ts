import { afterAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { loadCsf } from 'storybook/internal/csf-tools';
import webPackage from '../package.json';
import { cleanupAll, ownNodeProcess, withCleanup, type ProcessCustody } from './support/server-custody.ts';

const root = resolve(import.meta.dir, '../../..');
type Entry = { id: string; name: string; type: string; title: string; tags: string[]; importPath: string };
type Reply = {
  error?: unknown;
  result: {
    isError?: boolean;
    serverInfo?: { name: string; version: string };
    tools?: { name: string; description: string; inputSchema: unknown }[];
    content?: { type: string; text?: string }[];
  };
};
const activeCustodies = new Set<ProcessCustody>();
const activeLogClosers = new Set<() => void>();

afterAll(async () => {
  await cleanupAll([
    ...[...activeCustodies].map((custody) => ({
      label: `Storybook manifest group ${custody.pid ?? 'without pid'}`,
      run: () => custody.close(),
      timeoutMs: 7000,
    })),
    ...[...activeLogClosers].map((closeLog) => ({
      label: 'Storybook manifest log descriptor',
      run: closeLog,
    })),
  ]);
});

async function unusedPort() {
  const socket = createServer();
  await new Promise<void>((done, reject) => {
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', done);
  });
  const address = socket.address();
  if (!address || typeof address === 'string') throw new Error('No loopback port allocated');
  await new Promise<void>((done, reject) => socket.close((error) => (error ? reject(error) : done())));
  return address.port;
}

test('Standalone catalogues supply local MCP docs and story examples', async () => {
  for (const { workspace, title, overviewHeading, prop, port } of [
    {
      workspace: 'packages/ui',
      title: 'Media/Cover',
      overviewHeading: 'UI Library',
      prop: 'subject',
      port: await unusedPort(),
    },
    {
      workspace: 'apps/library',
      title: 'Library/Installed Games',
      overviewHeading: 'Explore REZICS Library',
      prop: 'development',
      port: await unusedPort(),
    },
    {
      workspace: 'apps/vault',
      title: 'Items/Logins',
      overviewHeading: 'Explore Vault',
      prop: 'scenario',
      port: await unusedPort(),
    },
    {
      workspace: 'apps/auth',
      title: 'Account/Account Site/Account Home',
      overviewHeading: 'Explore Account Web',
      prop: 'identity',
      port: await unusedPort(),
    },
    {
      workspace: 'apps/browser-extension',
      title: 'Connect/Side panel',
      overviewHeading: 'REZICS Browser',
      prop: 'entry',
      port: await unusedPort(),
    },
    {
      workspace: 'apps/web',
      title: 'Discover/Search/Search Refinement',
      overviewHeading: 'Review and share a state',
      prop: 'query',
      port: await unusedPort(),
    },
  ]) {
    const directory = resolve(root, '.temp/storybook-local-manifest', workspace);
    mkdirSync(directory, { recursive: true });
    const origin = `http://127.0.0.1:${port}`;
    const logPath = resolve(directory, 'server.log');
    const log = openSync(logPath, 'w');
    let terminal: string | undefined;
    const stages: string[] = [];
    let child: ChildProcess | undefined;
    let custody: ProcessCustody | undefined;
    let logOpen = true;
    const closeLog = () => {
      if (!logOpen) return;
      closeSync(log);
      logOpen = false;
      activeLogClosers.delete(closeLog);
    };
    activeLogClosers.add(closeLog);
    await withCleanup(async () => {
      child = spawn(
        'bun',
        ['run', '--cwd', workspace, 'storybook', '--host', '127.0.0.1', '--port', String(port), '--exact-port', '--ci'],
        {
          cwd: root,
          env: {
            ...process.env,
            CACHE_DIR: resolve(directory, 'cache'),
            // Each catalogue is tested independently using its full local index.
            STORYBOOK_DISABLE_COMPONENT_REF: '1',
          },
          detached: true,
          stdio: ['ignore', log, log],
        },
      );
      custody = ownNodeProcess(child, { label: `Storybook manifest ${workspace}` });
      activeCustodies.add(custody);
      child.once('error', (error) => {
        terminal = error.message;
      });
      child.once('exit', (code, signal) => {
        terminal = `exit=${code}, signal=${signal}`;
      });
      closeLog();
      writeFileSync(resolve(directory, 'ownership.json'), JSON.stringify({ pid: child.pid, workspace, root, origin }));
      const startupDeadline = Date.now() + 120_000;
      while (
        !/Storybook[^\n]*started|Local:\s*http/.test(readFileSync(logPath, 'utf8').replace(/\x1b\[[0-9;]*m/g, ''))
      ) {
        if (terminal) throw new Error(`Storybook startup failed: ${terminal}; see ${logPath}`);
        if (Date.now() > startupDeadline) throw new Error(`Storybook startup not ready; see ${logPath}`);
        await Bun.sleep(100);
      }
      stages.push('server started');
      // A single request per step. A timeout is a failure, never a reason to launch another request/server.
      async function read(path: string, name: string, init?: RequestInit) {
        const response = await fetch(`${origin}${path}`, { ...init, signal: AbortSignal.timeout(120_000) });
        const body = await response.text();
        writeFileSync(resolve(directory, name), body);
        expect(response.status, `${workspace}: ${path}`).toBe(200);
        return { response, body };
      }
      const index = JSON.parse((await read('/index.json', 'index.json')).body) as { entries: Record<string, Entry> };
      stages.push('index ready');
      // Each application serves individual messages from its own generated catalogue.
      const sourcePath =
        workspace === 'apps/web'
          ? '/src/zones/previews/sample-page.tsx'
          : workspace === 'apps/auth'
            ? '/src/password-input.tsx'
            : undefined;
      if (sourcePath) {
        const { body } = await read(sourcePath, 'translated-module.js');
        const modules = new Bun.Transpiler({ loader: 'js' });
        const imports = modules.scanImports(body).map(({ path }) => new URL(path, origin).pathname);
        expect(
          imports.some((file) => file.includes('/paraglide/messages/')),
          workspace,
        ).toBe(true);
        expect(
          imports.filter((file) => /\/paraglide\/messages(?:\/_index)?\.js$/.test(file)),
          workspace,
        ).toEqual([]);
      }
      const entries = Object.values(index.entries);
      const selected = entries.find((entry) => entry.type === 'story' && entry.title === title);
      if (!selected) throw new Error(`${workspace} has no story for ${title}`);
      const fileName = resolve(root, workspace, selected.importPath);
      const csf = loadCsf(readFileSync(fileName, 'utf8'), { fileName, makeTitle: (title) => title }).parse();
      expect(csf._meta?.title, fileName).toBe(title);
      expect(Object.values(csf._stories).map((story) => story.id), fileName).toContain(selected.id);
      let requestId = 0;
      let session: string | null = null;
      async function rpc(method: string, params: unknown, name: string) {
        const { response, body } = await read('/mcp', name, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            'MCP-Protocol-Version': '2025-03-26',
            ...(session ? { 'Mcp-Session-Id': session } : {}),
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
        });
        session = response.headers.get('Mcp-Session-Id') ?? session;
        const reply = JSON.parse(body.startsWith('event:') ? body.split('\ndata: ')[1]! : body) as Reply;
        expect(reply.error).toBeUndefined();
        expect(reply.result.isError, body).not.toBe(true);
        return reply.result;
      }
      const initialized = await rpc(
        'initialize',
        {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'local-catalogue-regression', version: '1' },
        },
        'initialize.txt',
      );
      expect(initialized.serverInfo).toMatchObject({
        name: '@storybook/addon-mcp',
        version: webPackage.devDependencies['@storybook/addon-mcp'],
      });
      const { tools } = await rpc('tools/list', {}, 'tools.txt');
      for (const name of ['docs-list', 'docs-show', 'docs-show-story']) {
        const tool = tools?.find((candidate) => candidate.name === name);
        expect(tool?.description.length).toBeGreaterThan(20);
        expect(tool?.inputSchema).toBeDefined();
      }
      // Native docgen serves development metadata on demand. Only static builds expose the JSON indexes.
      const componentId = selected.id.split('--')[0]!;
      const text = (result: Reply['result']) =>
        result.content
          ?.filter((item) => item.type === 'text')
          .map((item) => item.text)
          .join('\n') ?? '';
      const listed = text(
        await rpc('tools/call', { name: 'docs-list', arguments: { withStoryIds: true } }, 'docs-list.txt'),
      );
      expect(listed).toContain(componentId);
      expect(listed).toContain(selected.id);
      const overviewId = 'overview--docs';
      expect(index.entries[overviewId]).toMatchObject({ type: 'docs', title: 'Overview' });
      expect(listed).toContain(overviewId);
      const scope = (name: string) => {
        const schema = tools?.find((tool) => tool.name === name)?.inputSchema as {
          properties?: Record<string, unknown>;
        };
        return schema.properties?.storybookId ? { storybookId: 'local' } : {};
      };
      const shown = text(
        await rpc(
          'tools/call',
          { name: 'docs-show', arguments: { id: componentId, ...scope('docs-show') } },
          'docs-show.txt',
        ),
      );
      expect(shown).toContain(componentId);
      expect(shown).toContain(prop);
      const overview = text(
        await rpc(
          'tools/call',
          { name: 'docs-show', arguments: { id: overviewId, ...scope('docs-show') } },
          'docs-overview.txt',
        ),
      );
      expect(overview).toContain(overviewHeading);
      const story = text(
        await rpc(
          'tools/call',
          { name: 'docs-show-story', arguments: { storyId: selected.id, ...scope('docs-show-story') } },
          'docs-show-story.txt',
        ),
      );
      expect(story).toContain(selected.name);
      expect(story).toMatch(/```[^\n]*\n[\s\S]+?```/);
      stages.push('local MCP component and story selected');
    }, [
      {
        label: `Storybook manifest ${workspace} process group and terminal receipt`,
        timeoutMs: 8000,
        run: async () => {
          let custodyError: unknown;
          try {
            await custody?.close();
          } catch (error) {
            custodyError = error;
          }
          try {
            writeFileSync(resolve(directory, 'terminal.json'), JSON.stringify({ stages, terminal }));
          } catch (error) {
            if (custodyError) throw new AggregateError([custodyError, error], 'Storybook cleanup and receipt failed');
            throw error;
          }
          if (custodyError) throw custodyError;
        },
      },
      { label: `Storybook manifest ${workspace} log descriptor`, run: closeLog },
    ]);
  }
}, 600_000);

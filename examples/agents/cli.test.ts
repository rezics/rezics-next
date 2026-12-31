import { expect, test } from 'bun:test';
import { mcpSession } from './cli.ts';
import { optionsFromEnvironment } from './environment.ts';
import { agentAccount, agentToken } from '../../packages/client/tests/agent-token.ts';

test('manual configuration rejects credentials for a different account before opening private tools', async () => {
  const accountId = crypto.randomUUID();
  const token = (sub?: string, exp?: unknown) =>
    'fixture.' + Buffer.from(JSON.stringify({ sub, exp })).toString('base64url') + '.fixture';
  const settings = { REZICS_ORIGIN: 'https://kernel.test', REZICS_ACCOUNT_ID: accountId };
  const own = agentToken(accountId);
  const options = await optionsFromEnvironment({ ...settings, REZICS_ACCESS_TOKEN: own });
  expect(options).toMatchObject({ accountId, token: own });
  for (const credential of [
    agentToken(crypto.randomUUID()),
    token(undefined, Math.floor(Date.now() / 1000) + 60),
    token(accountId),
    token(accountId, 1),
    token(accountId, 'later'),
    'malformed',
  ]) {
    await expect(optionsFromEnvironment({ ...settings, REZICS_ACCESS_TOKEN: credential })).rejects.toThrow(
      'matching access token',
    );
  }
  await expect(optionsFromEnvironment({ REZICS_ACCESS_TOKEN: own })).rejects.toThrow('matching access token');
});

test('one host serves the installed guides offline and denies a direct call outside the advertised topics', async () => {
  const requests: string[] = [];
  const account = agentAccount();
  const handle = mcpSession({
    origin: 'https://kernel.test',
    ...account,
    access: 'publish',
    topics: ['knowledge'],
    fetch: (async (input) => {
      requests.push(String(input));
      throw new Error('Unexpected network request');
    }) as typeof fetch,
  });
  let id = 0;
  const rpc = async (method: string, params: object = {}) => {
    const reply = await handle(Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })));
    return JSON.parse(JSON.stringify(reply));
  };
  const welcome = await rpc('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'fixture', version: '1' },
  });
  expect(welcome.result.capabilities).toEqual({ tools: {}, resources: {} });
  await handle(Buffer.from(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })));
  const names: string[] = [];
  let cursor: string | undefined;
  do {
    const page = (await rpc('tools/list', { cursor })).result;
    names.push(...page.tools.map(({ name }: { name: string }) => name));
    cursor = page.nextCursor;
  } while (cursor);
  expect(names).toContain('knowledge_publish');
  expect(names).not.toContain('subject_create');
  expect((await rpc('tools/call', { name: 'subject_create', arguments: {} })).error.code).toBe(-32602);
  const index = await rpc('tools/call', { name: 'rezics_capabilities', arguments: {} });
  expect(JSON.stringify(index)).not.toContain(account.token);
  const capabilities = JSON.parse(index.result.content[0].text);
  expect(index.result.structuredContent).toEqual(capabilities);
  expect(capabilities.tools.map(({ name }: { name: string }) => name)).toEqual(names);
  const describe = async (tool: string) =>
    (
      await rpc('tools/call', {
        name: 'rezics_capabilities',
        arguments: { tool },
      })
    ).result;
  const detail = await describe('knowledge_publish');
  expect(detail.structuredContent).toMatchObject({
    access: 'publish',
    annotations: { destructiveHint: true },
    inputSchema: { type: 'object' },
  });
  const denied = await describe('subject_create');
  expect(denied.isError).toBe(true);
  expect(denied.structuredContent).toEqual(JSON.parse(denied.content[0].text));
  expect(denied.structuredContent.error).toMatchObject({ code: 'tool_unavailable', next: 'list_tools' });
  expect(JSON.stringify(denied)).not.toContain('inputSchema');
  const resources = (await rpc('resources/list')).result.resources;
  for (const { topic, href } of capabilities.guides) {
    const uri = 'rezics://skills/' + topic;
    expect(resources.some((row: { uri: string }) => row.uri === uri)).toBe(true);
    const file = await Bun.file(new URL('../../apps/web/public' + href, import.meta.url)).text();
    const guide = await rpc('tools/call', { name: 'rezics_guide', arguments: { topic } });
    expect(JSON.parse(guide.result.content[0].text).markdown).toBe(file);
    expect((await rpc('resources/read', { uri })).result.contents[0].text).toBe(file);
  }
  expect((await rpc('resources/read', { uri: 'file:///unlisted.md' })).error.code).toBe(-32002);
  expect(requests).toEqual([]);
});

test('tool pages belong to one connected inventory and expire on withdrawal', async () => {
  let active = true;
  const connect = async () => {
    const handle = mcpSession({
      origin: 'https://kernel.test',
      ...agentAccount(),
      access: 'publish',
      topics: ['subjects', 'knowledge', 'library', 'feeds'],
      host: { isCurrent: () => active },
    });
    await handle(
      Buffer.from(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            capabilities: {},
            clientInfo: { name: 'fixture', version: '1' },
            protocolVersion: '2025-11-25',
          },
        }),
      ),
    );
    await handle(Buffer.from(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })));
    return async (cursor?: string) =>
      JSON.parse(
        JSON.stringify(
          await handle(
            Buffer.from(
              JSON.stringify({
                jsonrpc: '2.0',
                id: 2,
                method: 'tools/list',
                params: { cursor },
              }),
            ),
          ),
        ),
      );
  };
  const first = await connect();
  const second = await connect();
  const { nextCursor } = (await first()).result;
  expect(typeof nextCursor).toBe('string');
  expect((await first()).result.nextCursor).toBe(nextCursor);
  expect((await first(nextCursor)).result.tools.length).toBeGreaterThan(0);
  expect((await second(nextCursor)).error.code).toBe(-32602);
  active = false;
  expect((await first(nextCursor)).error.code).toBe(-32602);
  expect((await first()).result.tools).toEqual([]);
});

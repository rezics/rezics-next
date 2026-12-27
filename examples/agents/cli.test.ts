import { expect, test } from 'bun:test';
import { mcpSession } from './cli.ts';

test('one host serves the installed guides offline and denies a direct call outside the advertised topics', async () => {
  const requests: string[] = [];
  const handle = mcpSession({
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    token: 'private-test-value',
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
  const names = (await rpc('tools/list')).result.tools.map(({ name }: { name: string }) => name);
  expect(names).toContain('knowledge_publish');
  expect(names).not.toContain('subject_create');
  expect((await rpc('tools/call', { name: 'subject_create', arguments: {} })).error.code).toBe(-32602);
  const index = await rpc('tools/call', { name: 'rezics_capabilities', arguments: {} });
  expect(JSON.stringify(index)).not.toContain('private-test-value');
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

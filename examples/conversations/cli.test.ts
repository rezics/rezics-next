import { expect, test } from 'bun:test';
import { conversationAgent } from '@rezics/client/conversation-agent';
import { mcpSession } from './cli.ts';

test('the local stdio session advertises only local operations and accepts inline data after initialization', async () => {
  const handle = mcpSession(conversationAgent());
  const rpc = (method: string, params: object = {}, id?: number) =>
    handle(Buffer.from(JSON.stringify({ jsonrpc: '2.0', id, method, params })));
  expect(await rpc('tools/list', {}, 1)).toMatchObject({ error: { code: -32002 } });
  await rpc(
    'initialize',
    { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
    2,
  );
  await rpc('notifications/initialized');
  expect(await rpc('tools/list', {}, 3)).toMatchObject({
    result: {
      tools: [{ name: 'conversation_import' }, { name: 'conversation_project' }, { name: 'conversation_export' }],
    },
  });
  expect(await rpc('tools/call', { name: 'conversation_publish' }, 4)).toMatchObject({ error: { code: -32602 } });
  expect(await rpc('tools/call', { name: 'conversation_import', arguments: { path: 'local-file' } }, 5)).toMatchObject({
    result: { isError: true },
  });
  const response = await rpc('tools/call', { name: 'conversation_import', arguments: { source: '## User\nHello' } }, 6);
  expect(response).toMatchObject({ result: { isError: false } });
  expect(JSON.stringify(response)).toContain('Hello');
});

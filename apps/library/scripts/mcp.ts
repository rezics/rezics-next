import schema from '@rezics/launcher-contract/extension.schema.json';
import { once } from 'node:events';
import { version } from '../package.json';
import { agentOperations, type AgentCommand } from '../src/main/agent-commands';
import { libraryTools } from '../src/main/automation-library-commands';
import { sendAutomation } from '../src/main/automation-transport';
import { record } from '../src/main/rpc-values';
import { checkInline, companionLimit, fields } from './extension-fixture';

const manifest = {
  type: 'object',
  description: 'Inline Launcher manifest. Use extension_schema for the complete schema.',
};
const fixture = {
  type: 'object',
  properties: {
    companions: {
      type: 'array',
      maxItems: companionLimit,
      items: {
        type: 'object',
        required: ['id', 'manifest'],
        properties: { id: { type: 'string' }, manifest },
        additionalProperties: false,
      },
    },
    game: {
      oneOf: [
        {
          type: 'object',
          properties: {
            executable: { type: 'string' },
            name: { type: 'string' },
            evidence: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 180 } },
          },
          required: ['executable', 'name'],
          additionalProperties: false,
        },
        {
          type: 'object',
          properties: { kind: { const: 'minecraft' }, name: { type: 'string' } },
          required: ['kind', 'name'],
          additionalProperties: false,
        },
      ],
    },
    settings: { type: 'object', additionalProperties: { type: 'boolean' } },
    checks: {
      type: 'array',
      minItems: 1,
      maxItems: 32,
      items: {
        type: 'object',
        required: ['kind', 'id'],
        properties: {
          kind: { enum: ['games', 'servers', 'views', 'surfaces', 'libraries', 'commands', 'loaders', 'resources'] },
          id: { type: 'string' },
          argument: { type: 'string' },
          expect: {
            description:
              'A command output string, normalized server address, ordered loader array of {name, enabled}, or resource scope {modId, folder, format: "zip"}.',
          },
          files: { type: 'array', items: { type: 'string' } },
          state: { type: 'string' },
        },
      },
    },
  },
  required: ['checks'],
  additionalProperties: false,
};
function tool(name: string, description: string, properties: Record<string, unknown>) {
  return {
    name,
    description,
    inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
  };
}
const tools = [
  tool('extension_schema', 'Read the Launcher manifest schema.', {}),
  tool('extension_validate', 'Check one inline manifest and compile its guest scripts without calling them.', {
    manifest,
  }),
  tool(
    'extension_test',
    'Run inline checks in an isolated offline profile. Supply local contribution IDs and inline companions to resolve dependencies.',
    {
      manifest,
      fixture,
    },
  ),
];

async function callTool(dataDir: string, params: unknown) {
  const { name, arguments: args } = record(params);
  const spec = tools.find((entry) => entry.name === name);
  if (!spec) throw new Error('Unknown tool.');
  const input = fields(args === undefined ? {} : args, spec.inputSchema.required);
  if (!spec.inputSchema.required.every((key) => Object.hasOwn(input, key))) throw new Error('Missing input.');
  if (name === 'extension_schema') return content(schema, false);
  try {
    const result = await checkInline(dataDir, input.manifest, input.fixture);
    // A guest may have failed while reading synthetic files. Only return assertion outcomes.
    const checks =
      'results' in result && Array.isArray(result.results)
        ? result.results.map(({ kind, id, passed }) => ({ kind, id, passed }))
        : undefined;
    const plan = 'dependencyPlan' in result ? result.dependencyPlan : undefined;
    const dependencyPlan = plan && {
      blocked: plan.blocked,
      dependencies: plan.dependencies.map(({ id, version, optional, status, installedVersion, chain }) => ({
        id,
        version,
        optional,
        status,
        installedVersion,
        chain,
      })),
    };
    return content(
      { id: result.id, version: result.version, sha256: result.sha256, passed: result.passed, checks, dependencyPlan },
      !result.passed,
    );
  } catch {
    // Never reflect filesystem details, source text or arbitrary validation errors across this boundary.
    return content({ error: 'Check the manifest and fixture with the local CLI for details.' }, true);
  }
}

function content(value: unknown, isError: boolean) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }], isError };
}

function failure(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

const id = { type: 'string', format: 'uuid' };
const option = { type: 'boolean' };
const agentInputs = {
  'agent-discover': {},
  'agent-plan': { offerId: id, subjectId: id, favorite: option, backup: option, library: option },
  'agent-overlay': { offerId: id },
  'agent-apply': { planId: id },
  'agent-status': { planId: id },
} satisfies Record<AgentCommand, Record<string, unknown>>;
const launcherTools = (Object.keys(agentInputs) as AgentCommand[]).map((command) => {
  const spec = tool(command.replace('-', '_'), agentOperations[command], agentInputs[command]);
  if (command !== 'agent-plan') return { command, tool: spec };
  // A repair has no model-selected fields. A novel requires all four choices.
  const inputSchema = {
    ...spec.inputSchema,
    required: ['offerId'],
    oneOf: [{ maxProperties: 1 }, { required: spec.inputSchema.required }],
  };
  return { command, tool: { ...spec, inputSchema } };
});
const agentTools = [...launcherTools, ...libraryTools];

async function callAgent(dataDir: string, params: unknown, client: { libraryOffer: string | undefined }) {
  const { name, arguments: args } = record(params);
  const entry = agentTools.find(({ tool }) => tool.name === name);
  if (!entry) throw new Error('Unknown tool.');
  const { properties, required } = entry.tool.inputSchema;
  const keys = Object.keys(properties);
  const input = fields(args === undefined ? {} : args, keys);
  const needed = entry.command === 'agent-plan' && Object.keys(input).length > 1 ? keys : required;
  if (!needed.every((key) => Object.hasOwn(input, key))) throw new Error('Missing input.');
  if (
    entry.command.startsWith('agent-library-') &&
    entry.command !== 'agent-library-offer' &&
    (!client.libraryOffer || input.offerId !== client.libraryOffer)
  ) {
    return content({ state: 'offer-required' }, true);
  }
  try {
    const reply = await sendAutomation(dataDir, { command: entry.command, argument: input });
    if (entry.command === 'agent-library-offer' && !reply.partial) {
      const { offerId } = record(reply.value);
      if (typeof offerId === 'string') client.libraryOffer = offerId;
    }
    if (entry.command === 'agent-library-end') client.libraryOffer = undefined;
    return content(reply.value, !!reply.partial);
  } catch {
    return content({ state: 'desktop-required' }, true);
  }
}

function session(dataDir: string, agent: boolean) {
  const client = { libraryOffer: undefined };
  let phase: 'new' | 'initializing' | 'ready' = 'new';
  return async (line: Buffer) => {
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line));
    } catch {
      return failure(null, -32700, 'Parse error');
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return failure(null, -32600, 'Invalid request');
    const { jsonrpc, method, id, params } = record(value);
    if (jsonrpc !== '2.0' || typeof method !== 'string') return failure(null, -32600, 'Invalid request');
    if (id === undefined) {
      if (phase === 'initializing' && method === 'notifications/initialized') phase = 'ready';
      return;
    }
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return failure(null, -32600, 'Invalid request');
    const reply = (result: unknown) => ({ jsonrpc, id, result });
    if (method === 'ping') return reply({});
    try {
      if (method === 'initialize' && phase === 'new') {
        const { protocolVersion, capabilities, clientInfo } = record(params);
        if (
          typeof protocolVersion !== 'string' ||
          typeof record(clientInfo).name !== 'string' ||
          typeof record(clientInfo).version !== 'string'
        )
          throw new Error();
        record(capabilities);
        phase = 'initializing';
        return reply({
          protocolVersion: ['2025-06-18', '2025-03-26', '2024-11-05'].includes(protocolVersion)
            ? protocolVersion
            : '2025-11-25',
          serverInfo: { name: agent ? 'rezics-launcher-agent' : 'rezics-extension-author', version },
          capabilities: { tools: {} },
        });
      }
      if (phase !== 'ready') return failure(id, -32002, 'Initialize the session first');
      if (method === 'tools/list') return reply({ tools: agent ? agentTools.map((entry) => entry.tool) : tools });
      if (method === 'tools/call')
        return reply(await (agent ? callAgent(dataDir, params, client) : callTool(dataDir, params)));
      return failure(id, -32601, 'Method not found');
    } catch {
      return failure(id, -32602, 'Invalid tool or parameters');
    }
  };
}

// Bound the frame before parsing, including when a peer never sends a newline.
export async function serveMcp(dataDir: string, mode: 'extension-mcp' | 'agent-mcp') {
  const handle = session(dataDir, mode === 'agent-mcp');
  const frame = Buffer.alloc(1024 * 1024);
  let length = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.from(chunk);
    let start = 0;
    while (start < bytes.length) {
      const end = bytes.indexOf(10, start);
      const part = bytes.subarray(start, end === -1 ? bytes.length : end);
      if (length + part.length > frame.length) throw new Error('MCP request exceeds 1 MiB.');
      length += part.copy(frame, length);
      if (end === -1) break;
      const response = await handle(frame.subarray(0, length));
      if (response && !process.stdout.write(JSON.stringify(response) + '\n')) await once(process.stdout, 'drain');
      length = 0;
      start = end + 1;
    }
  }
}

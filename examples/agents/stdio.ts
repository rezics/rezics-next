import { once } from 'node:events';
import { AgentError, type Guide, type rezicsAgent } from '@rezics/client/agent';

type Agent = ReturnType<typeof rezicsAgent>;
type Host = { name: string; instructions: string; guides?: readonly Guide[]; prefix?: string; rawImport?: string };
const maxBytes = 16 * 1024 * 1024;

/** Untrusted wording must not control the terminal or change the direction of a review. */
export function terminalText(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(
    /[\p{Bidi_Control}\u007f-\u009f\u2028\u2029]/gu,
    (character) => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'),
  );
}

function row(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function failure(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

export function errorData(error: unknown) {
  return {
    error:
      error instanceof AgentError
        ? error.toJSON()
        : { code: 'invalid_request', next: 'review_request', message: 'Invalid input or agent configuration.' },
  };
}

/** A session never accepts a path, account credential, origin or access grant in tool arguments. */
export function session(agent: Agent, host: Host) {
  const resources = (host.guides ?? []).map((guide) => ({
    guide,
    resource: {
      uri: 'rezics://skills/' + guide.topic,
      name: guide.name,
      description: guide.description,
      mimeType: 'text/markdown',
    },
  }));
  let phase: 'new' | 'initializing' | 'ready' = 'new';
  let structured = false;
  let inventory = '';
  const positions = new Map<string, number>();
  const cursors = new Map<number, string>();
  return async (line: Buffer) => {
    let request;
    try {
      request = row(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)));
    } catch {
      return failure(null, -32700, 'Parse error');
    }
    if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string')
      return failure(null, -32600, 'Invalid request');
    const { id, method } = request;
    if (id === undefined) {
      if (phase === 'initializing' && method === 'notifications/initialized') phase = 'ready';
      return;
    }
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return failure(null, -32600, 'Invalid request');
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result });
    const params = row(request.params);
    if (method === 'ping') return reply({});
    if (method === 'initialize' && phase === 'new') {
      const version = params?.protocolVersion;
      const client = row(params?.clientInfo);
      if (
        typeof version !== 'string' ||
        typeof client?.name !== 'string' ||
        typeof client.version !== 'string' ||
        !row(params?.capabilities)
      )
        return failure(id, -32602, 'Invalid initialization parameters');
      phase = 'initializing';
      structured = version !== '2025-03-26' && version !== '2024-11-05';
      return reply({
        protocolVersion: ['2025-06-18', '2025-03-26', '2024-11-05'].includes(version) ? version : '2025-11-25',
        serverInfo: { name: host.name, version: '1.0.0' },
        capabilities: { tools: {}, ...(resources.length ? { resources: {} } : {}) },
        instructions: host.instructions,
      });
    }
    if (phase !== 'ready') return failure(id, -32002, 'Initialize the session first');
    if (method === 'tools/list') {
      const available = agent.tools;
      const names = JSON.stringify(available.map(({ name }) => name));
      if (inventory !== names) {
        inventory = names;
        positions.clear();
        cursors.clear();
      }
      // Tokens are stable for retries within this live inventory. They confer no call rights.
      const cursor = params?.cursor;
      const offset = cursor === undefined ? 0 : typeof cursor === 'string' ? positions.get(cursor) : undefined;
      if (offset === undefined) return failure(id, -32602, 'Unknown cursor. Restart tools/list.');
      const tools: typeof available = [];
      let bytes = 0;
      for (let i = offset; i < available.length && tools.length < 32; ++i) {
        const item = available[i]!;
        bytes += Buffer.byteLength(JSON.stringify(item));
        if (tools.length && bytes > 256 * 1024) break;
        tools.push(item);
      }
      const next = offset + tools.length;
      if (next === available.length) return reply({ tools });
      const nextCursor = cursors.get(next) ?? crypto.randomUUID();
      cursors.set(next, nextCursor);
      positions.set(nextCursor, next);
      return reply({ tools, nextCursor });
    }
    if (resources.length && method === 'resources/list')
      return reply({ resources: resources.map(({ resource }) => resource) });
    if (resources.length && method === 'resources/templates/list') return reply({ resourceTemplates: [] });
    if (resources.length && method === 'resources/read') {
      if (typeof params?.uri !== 'string') return failure(id, -32602, 'Expected a guide URI');
      const selected = resources.find(({ resource }) => resource.uri === params.uri);
      if (!selected) return failure(id, -32002, 'Unknown resource');
      try {
        const { uri, mimeType } = selected.resource;
        return reply({ contents: [{ uri, mimeType, text: await selected.guide.read() }] });
      } catch {
        return failure(id, -32603, 'Guide unavailable');
      }
    }
    if (method !== 'tools/call') return failure(id, -32601, 'Method not found');
    const name = params?.name;
    if (typeof name !== 'string' || !agent.tools.some((tool) => tool.name === name))
      return failure(id, -32602, 'Unknown tool');
    function result(data: unknown, isError: boolean) {
      const value = row(data) ?? { value: data };
      return reply({
        content: [{ type: 'text', text: JSON.stringify(value) }],
        ...(structured && { structuredContent: value }),
        isError,
      });
    }
    try {
      return result(await agent.call(name, params?.arguments === undefined ? {} : params.arguments), false);
    } catch (error) {
      return result(errorData(error), true);
    }
  };
}

async function* frames(stream: AsyncIterable<Uint8Array>, multiple: boolean, limit = maxBytes) {
  const buffer = Buffer.alloc(limit);
  let length = 0;
  for await (const raw of stream) {
    const bytes = Buffer.from(raw);
    let start = 0;
    while (start < bytes.length) {
      const newline = multiple ? bytes.indexOf(10, start) : -1;
      const part = bytes.subarray(start, newline < 0 ? bytes.length : newline);
      if (length + part.length > limit)
        throw new AgentError(limit === maxBytes ? 'Input exceeds 16 MiB.' : 'The live MCP frame exceeds 256 KiB.');
      length += part.copy(buffer, length);
      if (newline < 0) break;
      if (length) yield buffer.subarray(0, length);
      length = 0;
      start = newline + 1;
    }
  }
  if (length || !multiple) yield buffer.subarray(0, length);
}

// A terminal decision can outlive a disconnected MCP client. Continue reading its
// protocol stream while a tool waits, but never run concurrent calls or queue unbounded input.
export class McpReviewStream {
  private readonly closed = new AbortController();
  private active: AbortSignal | undefined;
  signal = () => this.active ?? this.closed.signal;
  stop = () => this.closed.abort();

  async pump(
    input: AsyncIterable<Uint8Array>,
    handle: (line: Buffer) => Promise<unknown>,
    send: (reply: unknown, signal: AbortSignal) => Promise<void>,
  ) {
    const pending = new Map<unknown, AbortController>();
    let count = 0;
    let bytes = 0;
    let work = Promise.resolve();
    try {
      for await (const frame of frames(input, true, 256 * 1024)) {
        if (this.closed.signal.aborted) break;
        let message;
        try {
          message = row(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(frame)));
        } catch {
          // The ordinary MCP handler reports malformed JSON without echoing inputs.
        }
        if (message?.jsonrpc === '2.0' && message.id === undefined && message.method === 'notifications/cancelled') {
          pending.get(row(message.params)?.requestId)?.abort();
          continue;
        }
        const id = message?.id;
        const call = message?.method === 'tools/call' && (typeof id === 'string' || Number.isSafeInteger(id));
        if (count >= 8 || bytes + frame.length > 1024 * 1024 || (call && pending.has(id)))
          throw new AgentError('Finish pending MCP calls before starting more reviews.');
        const line = Buffer.from(frame);
        const controller = new AbortController();
        if (call) pending.set(id, controller);
        count++;
        bytes += line.length;
        work = work.then(async () => {
          const signal = AbortSignal.any([this.closed.signal, controller.signal]);
          this.active = signal;
          try {
            if (signal.aborted) return;
            const reply = await handle(line);
            if (!signal.aborted && reply !== undefined) await send(reply, signal);
          } catch {
            if (!signal.aborted) this.stop();
          } finally {
            if (call) pending.delete(id);
            this.active = undefined;
            count--;
            bytes -= line.length;
          }
        });
      }
    } finally {
      this.stop();
      await work;
    }
  }
}

export async function run(agent: Agent, host: Host, review?: McpReviewStream) {
  const command = process.argv[2] ?? 'tools';
  if (command === 'tools') {
    console.log(JSON.stringify(agent.tools, null, 2));
    return;
  }
  const multiple = command === 'mcp';
  const handle = session(agent, host);
  if (multiple && review) {
    const close = () => {
      review.stop();
      process.stdin.destroy();
    };
    process.stdout.once('close', close).once('error', close);
    try {
      await review.pump(process.stdin, handle, async (reply, signal) => {
        if (!process.stdout.write(JSON.stringify(reply) + '\n')) await once(process.stdout, 'drain', { signal });
      });
    } finally {
      process.stdout.off('close', close).off('error', close);
    }
    return;
  }
  for await (const frame of frames(process.stdin, multiple)) {
    let response;
    if (multiple) response = await handle(frame);
    else {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(frame);
      const input = command === host.rawImport ? { source: text } : JSON.parse(text.trim() || '{}');
      response = await agent.call((host.prefix ?? '') + command, input);
    }
    if (response !== undefined && !process.stdout.write(JSON.stringify(response) + '\n'))
      await once(process.stdout, 'drain');
  }
}

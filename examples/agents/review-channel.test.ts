import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import type { AgentDecision, AgentPolicy, RezicsAgentOptions } from '@rezics/client/agent';
import { personalAgentStarts } from '@rezics/client/agent-starts';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/client/personal-agent';
import { optionsFromEnvironment } from './environment.ts';
import { reviewQuestion, reviewRequests } from './review-channel.ts';
import { readOnlyReviewConfig } from './review-terminal.ts';
import { McpReviewStream } from './stdio.ts';

const tool = 'knowledge_memo_create';
const change = { key: crypto.randomUUID(), markdown: 'Read \u001b[2J\u202eprivate\nnotes.' };
const decision: AgentDecision = { tool, input: change, access: 'draft', operations: ['knowledge_memo.create'] };
const scopes = ['agent_memos:create'];

function fixture() {
  let current = true;
  const endpoint = { path: '/unused', session: 'paired-file', current: () => current };
  const calls: string[] = [];
  const personalSession = {
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    clientId: PERSONAL_AGENT_CLIENT_ID,
    scopes,
    expiresAt: Date.now() + 60_000,
    isActive: () => current,
    allows: (operation: string) => personalAgentAllows(scopes, operation),
    fetch: (async (input): Promise<Response> => {
      calls.push(String(input));
      throw new Error('No dispatch in the owner terminal');
    }) as typeof fetch,
  };
  const options = { personalSession, access: 'draft', topics: ['knowledge'] } satisfies RezicsAgentOptions;
  return {
    endpoint,
    options,
    personalSession,
    calls,
    retire() {
      current = false;
    },
  };
}

test('a fresh decision shows trusted metadata and every escaped argument without invoking the tool', async () => {
  const { options, endpoint, calls, retire } = fixture();
  const request = reviewRequests(options, endpoint, 'session');
  const first = request(decision)!;
  const second = request(decision)!;
  expect(first.frame).not.toBe(second.frame);
  const question = await reviewQuestion(options, endpoint, first.frame);
  expect(question!.text).not.toMatch(/[\u001b\u202e]/);
  const shown = JSON.parse(question!.text);
  expect(shown).toMatchObject({
    tool,
    accountId: options.personalSession.accountId,
    sessionId: options.personalSession.sessionId,
    effect: 'change',
    requiredAccess: 'draft',
    operations: ['knowledge_memo.create'],
    arguments: change,
  });
  expect(shown.description).toContain('memo');
  expect(calls).toHaveLength(0);
  retire();
  expect(question!.current()).toBe(false);
  expect(first.current()).toBe(false);
  expect(request(decision)).toBeUndefined();
});

test('a live prompt cannot widen a policy, borrow another session or disguise a write', async () => {
  const { personalSession, options, endpoint, calls } = fixture();
  const { sessionId, origin, accountId, expiresAt } = personalSession;
  const policy: AgentPolicy = { sessionId, origin, accountId, expiresAt, rules: [{ tool, exact: change }] };
  const restricted = { ...options, host: { policy } };
  const request = reviewRequests(restricted, endpoint, 'call');
  const approved = request(decision)!;
  expect(await reviewQuestion(restricted, endpoint, approved.frame)).toBeDefined();
  const other = request({ ...decision, input: { ...change, markdown: 'Another memo' } })!;
  expect(await reviewQuestion(restricted, endpoint, other.frame)).toBeUndefined();
  for (const candidate of [
    options,
    { ...restricted, access: 'publish' as const },
    { ...restricted, allowDiscard: true },
    { ...restricted, topics: ['knowledge', 'feeds'] as const },
    { ...restricted, personalSession: { ...personalSession, sessionId: crypto.randomUUID() } },
  ])
    expect(await reviewQuestion(candidate, endpoint, approved.frame)).toBeUndefined();
  const forged = request({ ...decision, access: 'read', operations: [] })!;
  expect(await reviewQuestion(restricted, endpoint, forged.frame)).toBeUndefined();
  const expired = JSON.stringify({ ...JSON.parse(approved.frame), expires: Date.now() - 1 }) + '\n';
  expect(await reviewQuestion(restricted, endpoint, expired)).toBeUndefined();
  expect(request({ ...decision, input: { ...change, markdown: '界'.repeat(30_000) } })).toBeUndefined();
  expect(calls).toHaveLength(0);
});

test('a reviewer cannot be selected by an approval-file workflow or another host selection', async () => {
  const env = { REZICS_AGENT_REVIEW_SOCKET: '/unused', REZICS_AGENT_SESSION: '/unused', REZICS_AGENT_TOPICS: 'rules' };
  await expect(optionsFromEnvironment(env)).rejects.toThrow('live review');
  const rule = { ...env, REZICS_AGENT_RULE_SELECTION_FILE: '/unused' };
  const task = { ...env, REZICS_AGENT_CHECKPOINT: '/unused' };
  await expect(optionsFromEnvironment(rule, 'review')).rejects.toThrow('live review');
  await expect(optionsFromEnvironment(task, 'session')).rejects.toThrow('live review');
});

test('a read-only start prints only its matching stdio settings and preserves an explicit account pin', () => {
  const env = {
    REZICS_AGENT_SESSION: '/private/desk\u202e/session.sqlite',
    REZICS_AGENT_REVIEW_SOCKET: '/private/desk\u202e/review.sock',
    REZICS_AGENT_TOPICS: 'api,knowledge',
    REZICS_AGENT_ACCESS: 'read',
  };
  for (const start of personalAgentStarts) {
    const settings = {
      ...env,
      REZICS_AGENT_TOPICS: 'api,' + start.topic,
      ...(start.id === 'notes' && { REZICS_ACCOUNT_ID: crypto.randomUUID() }),
    };
    const text = readOnlyReviewConfig({ ...settings, PROVIDER_KEY: 'private' }, start.scopes);
    expect(text).not.toContain('\u202e');
    expect(JSON.parse(text)).toEqual({
      mcpServers: {
        rezics: {
          command: process.execPath,
          args: ['--cwd=' + resolve(import.meta.dir, '../..'), '--no-env-file', 'examples/agents/cli.ts', 'mcp'],
          env: settings,
        },
      },
    });
  }
  for (const scopes of [['agent_memos:read', 'agent_memos:create'], ['agent_memos:create'], ['agent_feeds:read']])
    expect(() => readOnlyReviewConfig(env, scopes)).toThrow('--show-config');
  for (const extra of [
    { REZICS_AGENT_ACCESS: 'draft' },
    { REZICS_AGENT_TOPICS: 'api,knowledge,feeds' },
    { REZICS_AGENT_POLICY_FILE: '/private/policy' },
    { REZICS_AGENT_ALLOW_DISCARD: '1' },
    { REZICS_WEB_ORIGIN: 'https://example.test' },
  ])
    expect(() => readOnlyReviewConfig({ ...env, ...extra }, ['agent_memos:read'])).toThrow('--show-config');
});

const call = (id: number) => Buffer.from(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call' }) + '\n');

for (const interrupt of ['disconnect', 'cancel'] as const) {
  test('MCP ' + interrupt + ' retires a pending decision without a late reply', async () => {
    const review = new McpReviewStream();
    const waiting = Promise.withResolvers<void>();
    const sent = Promise.withResolvers<void>();
    const replies: unknown[] = [];
    async function* input() {
      yield call(1);
      await waiting.promise;
      if (interrupt === 'disconnect') return;
      yield Buffer.from('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":1}}\n');
      yield call(2);
      await sent.promise;
    }
    await review.pump(
      input(),
      async (frame) => {
        const { id } = JSON.parse(frame.toString());
        if (id === 1) {
          const signal = review.signal();
          waiting.resolve();
          await new Promise<void>((done) => signal.addEventListener('abort', () => done(), { once: true }));
        }
        return id;
      },
      async (reply) => {
        replies.push(reply);
        sent.resolve();
      },
    );
    expect(replies).toEqual(interrupt === 'disconnect' ? [] : [2]);
    expect(review.signal().aborted).toBe(true);
  });
}

test('overflow closes a supervised MCP stream instead of accumulating unreviewed calls', async () => {
  const review = new McpReviewStream();
  async function* input() {
    yield Buffer.concat(Array.from({ length: 9 }, (_, i) => call(i)));
  }
  const dispatched: string[] = [];
  const wait = async () => {
    const signal = review.signal();
    await new Promise<void>((done) => signal.addEventListener('abort', () => done(), { once: true }));
  };
  await expect(
    review.pump(input(), wait, async () => {
      dispatched.push('sent');
    }),
  ).rejects.toThrow('Finish pending MCP calls');
  expect(dispatched).toEqual([]);
  expect(review.signal().aborted).toBe(true);
});

import { expect, setSystemTime, test } from 'bun:test';
import {
  rezicsAgent,
  reviewAgentProposal,
  type AgentActivity,
  type AgentHost,
  type AgentPolicy,
  type PersonalAgentSession,
} from '../src/agent/index.ts';
import { agentToken } from './agent-token.ts';

const accountId = crypto.randomUUID();
const origin = 'https://kernel.test';
const sessionId = crypto.randomUUID();
const subjectId = crypto.randomUUID();
const expiresAt = Date.now() + 60_000;
const create = { key: crypto.randomUUID(), subjectId, title: 'Selected title' };
const notebook = 'knowledge_create_notebook';
const discover = 'knowledge_discover';
const topics = ['knowledge'] as const;
const paired = (send: () => Response): PersonalAgentSession => ({
  accountId,
  origin,
  sessionId,
  expiresAt,
  scopes: [],
  clientId: 'fixture',
  fetch: (async () => send()) as typeof fetch,
  isActive: () => true,
  allows: () => true,
});

test('a direct SDK grant must match the access JWT and expire even while a write is in flight', async () => {
  const exp = Math.floor(Date.now() / 1000) + 30;
  const options = { origin, accountId, topics, access: 'draft' } as const;
  for (const token of [agentToken(crypto.randomUUID()), agentToken(accountId, 1), 'opaque'])
    expect(() => rezicsAgent({ ...options, token })).toThrow('matching access token');
  const log: AgentActivity[] = [];
  const agent = rezicsAgent({
    ...options,
    token: agentToken(accountId, exp),
    host: { observe: (event) => log.push(event) },
    fetch: (async () => {
      setSystemTime(new Date(exp * 1000));
      return Response.json({ notebookId: crypto.randomUUID(), structureRevisionId: crypto.randomUUID() });
    }) as typeof fetch,
  });
  try {
    await expect(agent.call(notebook, create)).rejects.toThrow('Reconcile');
    expect(log.map(({ phase }) => phase)).toEqual(['started', 'withheld']);
    expect(agent.permissions).toEqual([]);
  } finally {
    setSystemTime();
  }
});

test('a paired connection alone cannot change a notebook or be mixed with another transport', async () => {
  const personalSession = paired(() => {
    throw new Error('unexpected transport');
  });
  const options = { personalSession, topics, access: 'draft' } as const;
  expect(() => rezicsAgent({ ...options, token: 'other' })).toThrow('paired');
  expect(() => rezicsAgent({ ...options, accountId: crypto.randomUUID() })).toThrow('paired');
  const agent = rezicsAgent(options);
  expect(agent.tools.some(({ name }) => name === notebook)).toBe(false);
  await expect(agent.call(notebook, create)).rejects.toThrow('disabled');
  const policy = { origin, accountId, expiresAt, rules: [{ tool: notebook, exact: create }] };
  expect(() => rezicsAgent({ ...options, host: { policy } })).toThrow('approval');
  const available = rezicsAgent({ ...options, host: { policy: { ...policy, sessionId } } });
  expect(available.tools.some(({ name }) => name === notebook)).toBe(true);
  expect(() => reviewAgentProposal({ rules: [{ tool: notebook, read: {} }] }, available.tools)).toThrow('exact');
  expect(() => reviewAgentProposal({ rules: [{ tool: notebook, exact: {} }] }, available.tools)).toThrow('schemas');
});

test('a private result survives renewal but is withheld when the observer sees a different pairing or grant', async () => {
  const page = { items: ['private memo'], next: null };
  const initial = { ...paired(() => Response.json(page)), scopes: ['agent_memos:read', 'agent_notes:read'] };
  const renewal = { expiresAt: expiresAt + 60_000, scopes: [...initial.scopes].reverse() };
  for (const update of [
    renewal,
    { origin: 'https://other.test' },
    { accountId: crypto.randomUUID() },
    { clientId: 'another-client' },
    { sessionId: crypto.randomUUID() },
    { scopes: ['agent_memos:read'] },
    { scopes: ['agent_memos:read', 'agent_ratings:read'] },
  ]) {
    const personalSession = { ...initial };
    const phases: string[] = [];
    const agent = rezicsAgent({
      topics,
      personalSession,
      host: {
        observe({ phase }) {
          phases.push(phase);
          if (phase === 'returned') Object.assign(personalSession, update);
        },
      },
    });
    const result = agent.call('knowledge_memo_list', {});
    if (update === renewal) {
      expect(await result).toEqual(page);
      continue;
    }
    await expect(result).rejects.toThrow('Access changed');
    expect(phases).toEqual(['started', 'returned', 'withheld']);
    Object.assign(personalSession, initial);
    expect(agent.tools).toEqual([]);
  }
});

test('reviewed reads keep their Subject across pages and suppress results after withdrawal', async () => {
  const log: AgentActivity[] = [];
  let active = true;
  let calls = 0;
  const policy: AgentPolicy = {
    origin,
    accountId,
    sessionId,
    expiresAt,
    rules: [{ tool: discover, read: { subjectId } }],
  };
  const agent = rezicsAgent({
    topics,
    personalSession: paired(() => {
      if (++calls === 2) active = false;
      return Response.json({ items: ['private result'], next: 'next' });
    }),
    host: { policy, isCurrent: () => active, observe: (event) => log.push(event) },
  });
  policy.rules.length = 0;
  expect(await agent.call('rezics_capabilities', { query: 'knowledge', effect: 'read', limit: 1 })).toMatchObject({
    tools: [{ name: discover }],
    nextOffset: null,
  });
  await expect(agent.call(discover, { subjectId: crypto.randomUUID() })).rejects.toThrow('approval');
  expect(await agent.call(discover, { subjectId })).toMatchObject({ next: 'next' });
  await expect(agent.call(discover, { subjectId, cursor: 'next' })).rejects.toThrow('Reconcile');
  expect(calls).toBe(2);
  expect(agent.tools).toEqual([]);
  expect(log.filter(({ tool }) => tool === discover).map(({ phase }) => phase)).toEqual([
    'denied',
    'started',
    'returned',
    'started',
    'withheld',
  ]);
  expect(JSON.stringify(log)).not.toContain(subjectId);
  expect(JSON.stringify(log)).not.toContain('private result');
});

test('only the full reviewed command crosses an asynchronous host decision', async () => {
  const bodies: unknown[] = [];
  const policy = { origin, accountId, expiresAt, rules: [{ tool: notebook, exact: { ...create } }] };
  const host: AgentHost = {
    policy,
    async authorize({ input }) {
      await Promise.resolve();
      (input as typeof create).title = 'dialog edit';
      return true;
    },
  };
  const agent = rezicsAgent({
    host,
    accountId,
    origin,
    topics,
    token: agentToken(accountId),
    access: 'draft',
    fetch: (async (input, init) => {
      bodies.push(await new Request(input, init).json());
      return Response.json({ notebookId: crypto.randomUUID(), structureRevisionId: crypto.randomUUID() });
    }) as typeof fetch,
  });
  await expect(agent.call(notebook, { ...create, key: crypto.randomUUID() })).rejects.toThrow('approval');
  const input = { ...create };
  const sending = agent.call(notebook, input);
  input.title = 'post-approval edit';
  await sending;
  expect(bodies).toEqual([{ subjectId, title: create.title }]);
});

test('activity failures can stop dispatch but cannot turn a saved notebook into a failed change', async () => {
  const receipt = { notebookId: crypto.randomUUID(), structureRevisionId: crypto.randomUUID() };
  const phases: string[] = [];
  let unavailable = 'started';
  let writes = 0;
  const agent = rezicsAgent({
    topics,
    access: 'draft',
    personalSession: paired(() => {
      writes++;
      return Response.json(receipt);
    }),
    host: {
      authorize: () => true,
      async observe({ phase }) {
        phases.push(phase);
        if (phase === unavailable) throw new Error('private file error');
      },
    },
  });
  await expect(agent.call(notebook, create)).rejects.toThrow('Nothing was sent');
  expect(writes).toBe(0);
  unavailable = 'returned';
  expect(await agent.call(notebook, create)).toEqual(receipt);
  expect(writes).toBe(1);
  expect(phases).toEqual(['started', 'denied', 'started', 'returned']);
});

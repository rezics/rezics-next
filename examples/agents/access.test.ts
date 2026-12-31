import { expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rezicsAgent } from '@rezics/client/agent';
import { loadPolicy, localAgentHost, recentActivity } from './access.ts';
import { prepareApproval } from './approve.ts';
import { agentToken } from '../../packages/client/tests/agent-token.ts';

test('terminal review uses the connection identity and cannot follow an assignment into another task', () => {
  const personalSession = {
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    clientId: 'fixture',
    sessionId: crypto.randomUUID(),
    expiresAt: Date.now() + 30_000,
    scopes: [],
    isActive: () => true,
    allows: () => true,
    fetch: (async () => {
      throw new Error('No transport during review');
    }) as typeof fetch,
  };
  const options = { personalSession, topics: ['knowledge'], access: 'draft' } as const;
  const rule = {
    tool: 'knowledge_create_notebook',
    exact: {
      key: crypto.randomUUID(),
      subjectId: crypto.randomUUID(),
      title: 'Reading list',
    },
  };
  const { policy } = prepareApproval(options, { rules: [rule] }, '15');
  expect(policy).toMatchObject({
    accountId: personalSession.accountId,
    origin: personalSession.origin,
    sessionId: personalSession.sessionId,
    expiresAt: personalSession.expiresAt,
  });
  expect(rezicsAgent({ ...options, host: { policy } }).tools.some(({ name }) => name === rule.tool)).toBe(true);
  const assignment = { taskId: crypto.randomUUID(), assistantId: crypto.randomUUID() };
  expect(() => rezicsAgent({ ...options, host: { policy: { ...policy, assignment } } })).toThrow('assignment');
});

test('a running host stops using a replaced approval even if the new file still matches', async () => {
  const scratch = join(import.meta.dir, '../../.temp');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'agent-access-'));
  try {
    const origin = 'https://kernel.test';
    const accountId = crypto.randomUUID();
    const path = join(directory, 'approval');
    const activity = join(directory, 'activity');
    const policy = JSON.stringify({
      origin,
      accountId,
      expiresAt: Date.now() + 60_000,
      rules: [{ tool: 'rezics_destinations', exact: {} }],
    });
    writeFileSync(path, policy, { mode: 0o600 });
    symlinkSync(path, path + '.link');
    expect(() => loadPolicy(path + '.link')).toThrow('private');
    chmodSync(path, 0o644);
    expect(() => loadPolicy(path)).toThrow('private');
    chmodSync(path, 0o600);
    const host = localAgentHost(path, activity)!;
    const agent = rezicsAgent({ origin, accountId, host, topics: ['api'], token: agentToken(accountId) });
    await agent.call('rezics_destinations', {});
    const events = recentActivity(activity);
    expect(events.map(({ phase }) => phase)).toEqual(['started', 'returned']);
    expect(events[0]?.callId).toEqual(events[1]?.callId);
    expect(JSON.stringify(events)).not.toContain(accountId);
    writeFileSync(path + '.new', policy, { mode: 0o600 });
    renameSync(path + '.new', path);
    expect(agent.permissions).toEqual([]);
    await expect(agent.call('rezics_destinations', {})).rejects.toThrow('disabled');
    writeFileSync(path, 'null');
    expect(() => localAgentHost(path)).toThrow('private');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

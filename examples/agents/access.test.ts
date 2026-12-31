import { expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rezicsAgent } from '@rezics/client/agent';
import { loadPolicy, localAgentHost, recentActivity } from './access.ts';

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
    const agent = rezicsAgent({ origin, accountId, host, topics: ['api'], token: 'test' });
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

import { expect, test } from 'bun:test';
import { cloudCommands, forCloudAccount } from '../shared/cloud';
import { cloudRpc } from './cloud-rpc';
import type { CloudAccount } from './cloud-context';

test('a delayed action keeps its reviewed account and cannot run under the replacement account', async () => {
  const calls: unknown[][] = [];
  const alice = forCloudAccount({
    async runCloudCommand(...args: unknown[]) { calls.push(args); },
  }, 'alice');
  const confirm = alice.approveAgentPlan;
  await confirm('selected-plan');
  expect(calls).toEqual([['alice', 'approveAgentPlan', ['selected-plan']]]);

  const boundary = new AbortController();
  const currentAccount = (): CloudAccount => ({ accountId: 'bob', signal: boundary.signal });
  const bridge = cloudRpc({ currentAccount } as Parameters<typeof cloudRpc>[0]);
  await expect(bridge.runCloudCommand('alice', 'approveAgentPlan', ['selected-plan'])).rejects.toThrow('selected');
  await expect(bridge.runCloudCommand('bob', 'constructor', [])).rejects.toThrow('selected');
  await expect(bridge.runCloudCommand('bob', 'launch', ['local-id'])).rejects.toThrow('selected');
  boundary.abort();
  for (const command of cloudCommands) {
    await expect(bridge.runCloudCommand('bob', command, [])).rejects.toThrow('selected');
  }
});

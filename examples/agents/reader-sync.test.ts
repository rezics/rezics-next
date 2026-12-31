import { expect, test } from 'bun:test';
import { readerConnection } from './reader-sync.ts';

test('reader sync rejects mixed authority before opening or renewing the named connection', async () => {
  const env = { REZICS_AGENT_TOPICS: 'library', REZICS_AGENT_SESSION: 'not-a-connection' };
  for (const extra of [
    { REZICS_AGENT_POLICY_FILE: 'other-policy' },
    { REZICS_AGENT_REVIEW_SOCKET: 'other-review' },
    { REZICS_AGENT_RULE_SELECTION_FILE: 'other-task' },
    { REZICS_AGENT_CHECKPOINT: 'other-assignment' },
    { REZICS_AGENT_ALLOW_DISCARD: '1' },
    { REZICS_AGENT_TOPICS: 'library,changes' },
  ])
    await expect(readerConnection({ ...env, ...extra })).rejects.toThrow('only library');
  for (const extra of [{ REZICS_ACCESS_TOKEN: 'another-token' }, { REZICS_ORIGIN: 'https://other.test' }])
    await expect(readerConnection({ ...env, ...extra })).rejects.toThrow('one personal connection');
});

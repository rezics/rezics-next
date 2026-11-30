import { expect, test } from 'bun:test';
import { synchronizeAccountAgent } from '../../src/access/account-agent-effect.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';

test('the shipped Person overview opens after the account agent is published', async () => {
  const driver = await createSemanticDriver(undefined, { linkProjection: 'external', strictCleanup: true });
  try {
    const { person, pool, send } = driver.fixtures;
    const account = await person('alice');
    const lookup = await send(null, 'GET', `/v1/accounts?ids=${encodeURIComponent(account.accountId)}`);
    expect(lookup.status, JSON.stringify(lookup.body)).toBe(200);
    const [{ handle }] = lookup.body.accounts as [{ handle: string }];
    const target = { account: handle };
    const bare = await send(null, 'POST', '/v1/pages:read', { target, languages: ['en'] });
    expect(bare.status, JSON.stringify(bare.body)).toBe(200);
    expect(bare.body).toHaveProperty('account', account.accountId);
    expect(bare.body).not.toHaveProperty('subject');

    await synchronizeAccountAgent(pool, account.accountId);
    const subject = accountAgentId(account.accountId);
    const projection = linkProjection(pool);
    const partition = partitionOf(routeOf(subject)!);
    for (let batch = 0; ; batch++) {
      const result = await projection.run(partition);
      if (result.status !== 'read' || result.envelopes === 0) break;
      if (batch === 9) throw new Error('Account agent link projection did not drain');
    }
    const published = await send(null, 'GET', `/v1/subjects/${subject}?language=en`);
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    expect(published.body.subject).toMatchObject({ id: subject, type: 'schema:Person' });

    const page = await send(null, 'POST', '/v1/pages:read', { target, languages: ['en'] });
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    expect(page.body).toMatchObject({
      account: account.accountId,
      subject,
      template: { scope: 'type', key: 'schema:Person' },
      viewer: { state: 'anonymous', actions: { statementPropose: 'denied' } },
    });
  } finally {
    await driver.close();
  }
}, 120_000);

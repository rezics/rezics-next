import type { Pool } from 'pg';
import { deadlineFor } from '../request/deadline.ts';
import { ensureStandingParentGrant } from './access-port.ts';
import type { Access, AccountActor } from '../request/access.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import readGlobalContext from '../semantic/setup-read-global.sql';

/** Install Global reaction, reporting, and publication standing once, respecting revocations. */
export async function setupContent(pool: Pool): Promise<void> {
  const actor: AccountActor = {
    kind: 'account',
    // A separate setup principal keeps its receipt independent of semantic setup.
    accountId: '00000000-0000-8000-8000-000000000002',
    clientId: 'content-setup',
    scopes: [],
    requestedBy: null,
    authnEpoch: 1,
  };
  const access: Access = {
    async authenticate() {
      throw new Error('Setup access cannot authenticate');
    },
    async authorize() {
      return true;
    },
  };
  const parent = {
    resource: { route: 0, id: GLOBAL_CONTEXT },
    async validate(client: { query: Pool['query'] }) {
      const found = await readGlobalContext.run(client, { route: 0, context_id: GLOBAL_CONTEXT });
      return found !== null;
    },
  };
  const context = { pool, deadline: deadlineFor(30_000), actor };
  const authority = {
    action: 'content.setup',
    resource: parent.resource,
    denied: () => new Error('Content setup denied'),
    async authorize() {
      return 'execute' as const;
    },
  };
  await ensureStandingParentGrant({
    access,
    parent,
    authority,
    context,
    actions: ['reaction:set'],
  });
  await ensureStandingParentGrant({
    access,
    parent,
    authority,
    context: { ...context, actor: { ...actor, accountId: '00000000-0000-8000-8000-000000000003' } },
    actions: ['report:create'],
  });
  await ensureStandingParentGrant({
    access,
    parent,
    authority,
    context: { ...context, actor: { ...actor, accountId: '00000000-0000-8000-8000-000000000004' } },
    actions: ['thread:create'],
  });
}

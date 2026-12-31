import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import type { FilterDocument } from '@rezics/filter';
import { Pool } from 'pg';
import { bindLibraryDomain, requireLibraryDomain } from '../../src/library/domain-binding.ts';
import { firstPartyAuth, firstPartyCredentials } from '../support/first-party-credentials.ts';
import { discoveryKey } from '../support/released-discovery.ts';
import { testKernel } from '../support/test-kernel.ts';
import { createOwnerFilterFixture, ownerRecord, ownerStatus, ownerString } from './support/owner-filter-fixture.ts';

test('paired operation review requires the original private families and current access to the source', async () => {
  let pool: Pool | undefined;
  const f = await createOwnerFilterFixture({
    kernelPool(url) {
      pool = new Pool({ connectionString: url });
      return pool;
    },
  });
  const original = requireLibraryDomain();
  try {
    if (!pool) throw new Error('Missing native owner fixture pool');
    const { native, collectionId, leaves } = f;
    await native.prepareOwnerIndex('bob');
    async function capture(filter?: FilterDocument) {
      const result = await native.request(
        'bob',
        'POST',
        '/v1/libraryOperations',
        {
          action: 'set_status',
          state: f.state.id,
          selection: { kind: 'query', sourceId: collectionId, ...(filter && { filter: JSON.stringify(filter) }) },
        },
        discoveryKey(),
      );
      ownerStatus(result, 201);
      const { operation } = result.body;
      ownerRecord(operation);
      ownerRecord(operation.selectionSource);
      return { operationId: ownerString(operation.id), revision: operation.selectionSource.revision };
    }
    // Alice curates the public source. Bob's completed session is his only private support.
    const absent = await capture({ not: leaves.session });
    const present = await capture(leaves.presence);
    const plain = await capture();
    const credential = firstPartyCredentials(testKernel({ pool, auth: firstPartyAuth }));
    const scopes = 'agent_library:read agent_collections:read';
    const pair = (grant: string) => credential(native.personas.bob.accountId, grant, PERSONAL_AGENT_CLIENT_ID);
    const basic = await pair(scopes);
    const progress = await pair(scopes + ' agent_progress:read');
    async function review(client: typeof basic, operationId: string, status: number) {
      const operation = client.libraryOperations({ operationId });
      const header = await operation.get();
      expect(header.status).toBe(status);
      const page = await operation.outcomes.get({ query: { limit: 20 } });
      expect(page.status).toBe(status);
      return page.data?.outcomes.map((row) => row.subjectId);
    }
    await review(basic, absent.operationId, 403);
    await review(basic, present.operationId, 403);
    expect(await review(basic, plain.operationId, 200)).toHaveLength(5);
    expect(await review(progress, present.operationId, 200)).toEqual([f.subjects.noEntry.id]);
    const missing = await review(progress, absent.operationId, 200);
    expect(missing).toHaveLength(4);
    expect(missing).not.toContain(f.subjects.noEntry.id);

    ownerStatus(
      await native.request(
        'alice',
        'PATCH',
        '/v1/collections/' + collectionId,
        { revision: plain.revision, visibility: 'private' },
        discoveryKey(),
      ),
      200,
    );
    await review(basic, plain.operationId, 404);
    await review(progress, present.operationId, 404);
    ownerStatus(await native.request('bob', 'GET', '/v1/libraryOperations/' + plain.operationId), 200);
  } finally {
    bindLibraryDomain(original);
    await f.close();
  }
}, 180_000);

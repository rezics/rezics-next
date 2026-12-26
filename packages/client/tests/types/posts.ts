import type { DocumentSnapshot } from '@rezics/document';
import type { KernelClient } from '../../src/index.ts';
export async function posting(client: KernelClient, snapshot: DocumentSnapshot, id: string, revisionId: string) {
  const body = { body: snapshot, licence: 'CC0-1.0' };
  const options = { headers: { 'idempotency-key': 'authoring' } };
  await client.threads({ id }).posts.post({ ...body, visibility: 'protected' }, options);
  // @ts-expect-error revisions cannot enter protected visibility
  await client.posts({ id }).revisions.post({ ...body, visibility: 'protected' }, options);
  // @ts-expect-error visibility may be omitted but cannot be null
  await client.threads({ id }).posts.post({ ...body, visibility: null }, options);
  // @ts-expect-error visibility may be omitted but cannot be null
  await client.posts({ id }).revisions.post({ ...body, visibility: null }, options);
  const revision = client.posts({ id }).revisions({ revisionId });
  // @ts-expect-error Only the edition identity compatibility value is supported.
  await revision.get({ query: { editionIdentity: 'false' } });
}

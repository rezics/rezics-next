import { randomUUID } from 'node:crypto';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { NativeWebStack } from './stack.ts';

async function post<T>(
  stack: NativeWebStack,
  persona: string,
  path: string,
  body: unknown,
  status: number,
  key: string = randomUUID(),
): Promise<T> {
  const response = await stack.kernel(
    path,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) },
      body: JSON.stringify(body),
    },
    persona,
  );
  if (response.status !== status)
    throw new Error(`Publication fixture POST ${path} failed (${response.status}): ${await response.text()}`);
  return (await response.json()) as T;
}

export type PublishAttachmentWorkPlace = {
  placeId: string;
  conceptId: string;
};

/** Global supplies the publication policy. The Concept is an independent discussion Subject. */
export async function createPublishAttachmentWorkPlace(stack: NativeWebStack): Promise<PublishAttachmentWorkPlace> {
  const alice = await stack.authPersona('alice');
  await post(
    stack,
    'governor',
    '/v1/grants',
    {
      resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
      subject: { kind: 'account', id: alice.accountId },
      actions: ['subject:create'],
      valid: '(,)',
    },
    201,
  );
  const label = `Work discussion ${randomUUID().slice(0, 8)}`;
  const { subject } = await post<{ subject: { id: string; type: string; labels: Record<string, string> } }>(
    stack,
    'alice',
    '/v1/subjects',
    { type: 'skos:Concept', labels: { en: label } },
    201,
  );
  if (!subject.id || subject.type !== 'skos:Concept' || subject.labels.en !== label)
    throw new Error('Publication fixture did not create the requested Concept');
  return { placeId: PAGE_GLOBAL_CONTEXT, conceptId: subject.id };
}

export async function trustAccount(stack: NativeWebStack, accountId: string): Promise<void> {
  const key = randomUUID();
  const { rateTier } = await post<{ rateTier: { accountId: string; tier: string } }>(
    stack,
    'governor',
    `/v1/accounts/${encodeURIComponent(accountId)}:setRateTier`,
    { key, tier: 'trusted' },
    200,
    key,
  );
  if (rateTier?.accountId !== accountId || rateTier.tier !== 'trusted')
    throw new Error('Publication fixture did not acknowledge the requested trusted rate tier');
}

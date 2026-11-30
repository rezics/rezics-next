import { SESSION_HEADER, type Kernel, type KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { preparedPrivateReaderOrigin } from './private-reader-origin';

export type OwnAppealStatus = Kernel['~Routes']['v1']['moderation-appeals'][':id']['get']['response'][200]['status'];
export type AppealReceiptSelection = { id: string; decisionId: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function selection(value: unknown): AppealReceiptSelection {
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !uuid.test(value.id) ||
    !('decisionId' in value) ||
    typeof value.decisionId !== 'string' ||
    !uuid.test(value.decisionId)
  )
    throw new Error('Invalid appeal receipt');
  return { id: value.id, decisionId: value.decisionId };
}

/** Use the exact native owner receipt and admit only the outcome for this decision. */
export async function loadOwnAppealStatus(
  client: Pick<KernelClient, 'moderation-appeals'>,
  { id, decisionId }: AppealReceiptSelection,
  authorization: string,
): Promise<OwnAppealStatus | null> {
  const result = await client['moderation-appeals']({ id }).get({
    headers: { authorization },
    fetch: { cache: 'no-store' },
  });
  const receipt = result.data;
  if (
    result.error ||
    !result.response?.headers.get(SESSION_HEADER) ||
    !receipt ||
    receipt.id !== id ||
    receipt.decisionId !== decisionId
  )
    return null;
  return receipt.status === 'pending' || receipt.status === 'upheld' || receipt.status === 'reversed'
    ? receipt.status
    : null;
}

export const readOwnAppealReceipt = createServerFn({ method: 'GET' })
  .validator(selection)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !readerOrigin) return { readerOrigin: null, status: null };
    return { readerOrigin, status: await loadOwnAppealStatus(kernelClient(), data, authorization) };
  });

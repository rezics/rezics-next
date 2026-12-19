import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { boundViewer } from '../../accounts/profile-editor/request';
import { accountSelector, routedId } from '../../accounts/identity-lookup';
import { reviewWithin } from '../../accounts/resource-access/request';
import { kernelClient } from '../../kernel/client';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { readAccountDetail, type AccountResult } from './data';

export type AccountRead = {
  origin: PrivateReaderOrigin;
  query: string;
  validUntil: number;
  result: AccountResult;
} | null;

export const readStaffAccount = createServerFn({ method: 'GET' })
  .validator((value: { query: string; viewerId: string }) => {
    if (
      !routedId(value.viewerId) ||
      typeof value.query !== 'string' ||
      value.query.length > 65 ||
      !accountSelector(value.query)
    )
      throw new Error('Invalid account selection');
    return { viewerId: value.viewerId, query: value.query };
  })
  .handler(async ({ data }): Promise<AccountRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const nativeOrigin = (env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN;
    if (!nativeOrigin) return null;
    const authorization = await reviewWithin(
      () => boundViewer(request, env as Partial<SessionEnv>, data.viewerId),
      request.signal,
    );
    const origin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !origin) return null;
    const validUntil = Date.now() + 30_000;
    const result = await readAccountDetail(
      kernelClient(),
      nativeOrigin,
      authorization,
      data.viewerId,
      data.query,
      request.signal,
    );
    return { origin, query: data.query, validUntil, result };
  });

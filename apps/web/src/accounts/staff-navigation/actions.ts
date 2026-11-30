import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { parseSelection } from '../erasure-progress/data';
import { readWithin } from '../management/read-deadline';
import { boundViewer } from '../profile-editor/request';
import { readAccountStaffEligibility, type AccountStaffEligibility } from './eligibility';

export type AccountStaffRead = {
  accountId: string;
  origin: PrivateReaderOrigin;
  eligibility: AccountStaffEligibility;
  validUntil: number;
} | null;

export const readAccountStaffNavigation = createServerFn({ method: 'GET' })
  .validator(parseSelection)
  .handler(async ({ data }): Promise<AccountStaffRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const nativeOrigin = (env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN;
    if (!nativeOrigin) return null;
    try {
      const authorization = await readWithin(
        () => boundViewer(request, env as Partial<SessionEnv>, data.viewerId),
        request.signal,
        10_000,
      );
      const origin = await preparedPrivateReaderOrigin(request, authorization);
      if (!authorization || !origin) return null;
      const validUntil = Date.now() + 30_000;
      const eligibility = await readAccountStaffEligibility(
        kernelClient(),
        nativeOrigin,
        authorization,
        data,
        request.signal,
      );
      return { accountId: data.accountId, origin, eligibility, validUntil };
    } catch {
      return null;
    }
  });

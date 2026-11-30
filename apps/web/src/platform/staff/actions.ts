import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { readStaffDuties, type StaffDuties } from './eligibility';

export type StaffRead = { origin: PrivateReaderOrigin; duties: StaffDuties } | null;

export const readStaffTools = createServerFn({ method: 'GET' }).handler(async (): Promise<StaffRead> => {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await withVerificationDeadline(() => prepareSession(request, env as Partial<SessionEnv>), request.signal);
  const authorization = viewerCredential(request);
  const origin = await preparedPrivateReaderOrigin(request, authorization);
  if (!authorization || !origin || !hasKernelOrigin()) return null;
  return { origin, duties: await readStaffDuties(kernelClient(), authorization, request.signal) };
});

import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { validateRealmClaimWithdrawal, type RealmClaimWithdrawalInput } from './realm-claim-status';
import { writeRealmClaimWithdrawal } from './realm-claim-status-native';

export const submitRealmClaimWithdrawal = createServerFn({ method: 'POST' })
  .validator((input: RealmClaimWithdrawalInput) => validateRealmClaimWithdrawal(input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return writeRealmClaimWithdrawal(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

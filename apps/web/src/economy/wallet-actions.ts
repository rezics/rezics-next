import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../kernel/platform-closed';

type ReadFailure = { kind: 'missing' | 'denied' | 'unavailable' };
type FundingIntents = ReturnType<KernelClient['economy']['test-funding']['intents']>;
type FundingIntent = NonNullable<Awaited<ReturnType<FundingIntents['get']>>['data']>;

export type FundingReadOutcome = { kind: 'found'; intent: FundingIntent } | ReadFailure;
export type WalletRecipientResult =
  | { kind: 'found'; recipient: { id: string; handle: string; displayName: string | null } }
  | ReadFailure;

function failure(status: number): ReadFailure {
  if (status === 404) return { kind: 'missing' };
  if (status === 401 || status === 403) return { kind: 'denied' };
  return { kind: 'unavailable' };
}

const fetch = { cache: 'no-store', redirect: 'manual' } as const;

export async function readWalletRecipient(client: KernelClient, handle: string): Promise<WalletRecipientResult> {
  try {
    const result = await client.economy['transfer-recipient'].get({ query: { handle }, fetch });
    return !result.error && result.data ? { kind: 'found', recipient: result.data } : failure(result.status);
  } catch (error) {
    return isPlatformClosedError(error) ? { kind: 'denied' } : { kind: 'unavailable' };
  }
}

export async function readWalletFundingIntent(client: KernelClient, intentId: string): Promise<FundingReadOutcome> {
  try {
    const result = await client.economy['test-funding'].intents({ intentId }).get({ fetch });
    return !result.error && result.data ? { kind: 'found', intent: result.data } : failure(result.status);
  } catch (error) {
    return isPlatformClosedError(error) ? { kind: 'denied' } : { kind: 'unavailable' };
  }
}

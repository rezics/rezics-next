import { sendBookGiveaway, type KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import type { GiveawayRequest, GiveawayResult } from './request';

export async function requestGiveaway(
  client: KernelClient,
  request: GiveawayRequest,
  signal: AbortSignal,
): Promise<GiveawayResult> {
  const failure = (status?: number): GiveawayResult => {
    if (status === 401 || status === 403) return { kind: 'denied' };
    if (status === 400 || status === 404 || status === 409 || status === 422) return { kind: 'changed' };
    return { kind: request.kind === 'download' ? 'unavailable' : 'uncertain' };
  };
  try {
    if (request.kind === 'download') {
      const { id, review, offset } = request;
      const result = await client.bookGiveaways.download.post(
        { id, review, offset },
        { fetch: { signal, cache: 'no-store', redirect: 'manual' } },
      );
      return !result.error && result.data ? { kind: 'file', chunk: result.data } : failure(result.status);
    }
    const result = await sendBookGiveaway(client, request, signal);
    return !result.error && result.data?.id === request.id && result.data.kind === request.kind
      ? { kind: 'accepted' }
      : failure(result.status);
  } catch (error) {
    return failure(isPlatformClosedError(error) ? 403 : undefined);
  }
}

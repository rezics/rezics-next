import type { KernelClient } from '@rezics/client';
import { loadAudit } from './data';

export async function readAuditDuty(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<{ state: 'permitted'; destination: 'audit'; validUntil: number } | { state: 'denied' | 'unavailable' }> {
  const validUntil = Date.now() + 30_000;
  const result = await loadAudit(client, authorization, { limit: 1 }, signal);
  if (result.state === 'ready') return { state: 'permitted', destination: 'audit', validUntil };
  return { state: result.state === 'denied' ? 'denied' : 'unavailable' };
}

import { ArtifactTransferError, ArtifactVerificationError } from '@rezics/distribution/artifacts';
import { CatalogRequestError } from '@rezics/launcher-core';
import { record } from './rpc-values';
import { setTimeout as wait } from 'node:timers/promises';
import { type GameTransferPlan, type LocalTask } from '../shared/task-hub';

export function transferPlan(value: unknown): GameTransferPlan {
  const { limitKiB, playingKiB, fromHour, untilHour, parallel } = record(value);
  if (
    typeof limitKiB !== 'number' ||
    typeof playingKiB !== 'number' ||
    typeof fromHour !== 'number' ||
    typeof untilHour !== 'number'
  )
    throw new Error('Enter numeric bandwidth limits and local hours.');
  if (
    ![limitKiB, playingKiB].every(
      (rate) => Number.isSafeInteger(rate) && rate >= 0 && rate <= Number.MAX_SAFE_INTEGER / 1024,
    ) ||
    ![fromHour, untilHour].every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23) ||
    (parallel !== 1 && parallel !== 2)
  )
    throw new Error('Check the download limits and hours.');
  return { limitKiB, playingKiB, fromHour, untilHour, parallel };
}

export function transferWindow({ fromHour, untilHour }: GameTransferPlan, hour: number) {
  return (
    fromHour === untilHour ||
    (fromHour < untilHour ? hour >= fromHour && hour < untilHour : hour >= fromHour || hour < untilHour)
  );
}

export function gameFailure(error: unknown, phase?: LocalTask['livePhase']): LocalTask['issue'] {
  if (error instanceof ArtifactTransferError || (error instanceof Error && error.name === 'TimeoutError'))
    return 'network';
  if (error instanceof ArtifactVerificationError) return 'verification';
  if (error instanceof CatalogRequestError)
    return error.status >= 500 || error.status === 408 || error.status === 429 ? 'network' : 'review';
  const code = (error as NodeJS.ErrnoException | null)?.code;
  const reason = error instanceof Error ? error.message : '';
  if (code === 'ENOSPC' || /space|volume/i.test(reason)) return 'space';
  if (/verify|integrity|digest|checksum|hash/i.test(reason)) return 'verification';
  if (code === 'EIO' || code === 'EPERM' || code === 'EACCES' || /unable to write|reconnect the drive/i.test(reason))
    return 'disk';
  if (/release|review|published/i.test(reason)) return 'review';
  if (/network|download|timed out|source|fetch/i.test(reason)) return 'network';
  return phase === 'verifying' ? 'verification' : phase === 'staging' ? 'disk' : 'review';
}

// One token balance across all host game transfers. Debit actual response bytes, including replayed prefixes.
// Re-read player settings and session state while waiting so changing a limit takes effect mid-response.
export class GameBandwidth {
  private balance = 0;
  private tick = performance.now();
  constructor(private readonly current: () => { allowed: boolean; limitKiB: number }) {}

  async receive(bytes: number, signal: AbortSignal) {
    let remaining = bytes;
    while (remaining > 0) {
      signal.throwIfAborted();
      const { allowed, limitKiB } = this.current();
      if (!allowed) {
        this.balance = 0;
        this.tick = performance.now();
        await wait(400, undefined, { signal });
        continue;
      }
      if (!limitKiB) return;
      const now = performance.now();
      const rate = limitKiB * 1024;
      this.balance = Math.min(rate / 4, this.balance + (rate * (now - this.tick)) / 1000);
      this.tick = now;
      const received = Math.min(this.balance, remaining);
      this.balance -= received;
      remaining -= received;
      if (remaining > 0)
        await wait(Math.max(1, Math.min(125, Math.ceil((remaining / rate) * 1000))), undefined, { signal });
    }
  }
}

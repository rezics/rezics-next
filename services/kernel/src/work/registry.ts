import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import type { WorkClient } from './client.ts';
import type { registerEffects, Effect, NativeEffect } from '../events/effects.ts';
import type { WORK_QUEUES } from './queues.ts';
import type { HistoryRegistry } from '../history/contract/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { CurrentConsentReader } from '../access/auth-consent.ts';
import type { Access } from '../request/access.ts';
import type { KindConsentParticipant } from '@rezics/auth-contract';
import type { SelectedRuntime } from './selected-runtime.ts';
import type { WorkService } from './contract/index.ts';

export type { WorkService } from './contract/index.ts';
export { startPageService } from './polling.ts';
export type { PageLag } from '../events/relay-health.ts';

export type WorkerAuthorization = Readonly<{ access: Access; readConsent: CurrentConsentReader }>;

export type WorkContext = {
  readonly pool: Pool;
  readonly queues: typeof WORK_QUEUES;
  readonly client: WorkClient;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly clock: KernelClock;
  readonly drainOriginals?: boolean;
  readonly history?: HistoryRegistry;
  getAuthorization(): WorkerAuthorization;
  getSelectedRuntime?(): SelectedRuntime;
  getKindConsentParticipant?(deadline: number): KindConsentParticipant | undefined;
  addEffects(effects: Effect[]): void;
  addNativeEffects?(effects: NativeEffect[]): void;
  addService(start: () => WorkService | Promise<WorkService>, options?: { servesOriginals: true }): void;
};
export type WorkModule = { name: string; register(context: WorkContext): void | Promise<void> };

/** Retire only the exact recurring producer replaced by a native service.
 * No queued run, receipt or permanent SDK writer evidence is removed. */
export async function retireWorkSchedule(
  { client, drainOriginals }: Pick<WorkContext, 'client' | 'drainOriginals'>,
  expected: { scheduleName: string; workflowName: string; schedule: string; queueName: string | null },
): Promise<void> {
  if (drainOriginals || client.preserveSchedules) return;
  const row = await client.getSchedule(expected.scheduleName);
  if (!row) return;
  if (
    row.scheduleName !== expected.scheduleName ||
    row.workflowName !== expected.workflowName ||
    row.queueName !== expected.queueName ||
    row.schedule !== expected.schedule
  )
    throw new Error(`Unexpected owner for schedule ${expected.scheduleName}`);
  await client.deleteSchedule(expected.scheduleName);
}

export type WorkOptions = {
  databaseUrl: string;
  executorId?: string;
  drainOriginals?: boolean;
  pool: Pool;
  client: WorkClient;
  env?: Readonly<Record<string, string | undefined>>;
  clock?: KernelClock;
  receiptKeys?: KeyRing;
};
export type ComposedWork = {
  effects: ReturnType<typeof registerEffects>;
  launch(): Promise<void>;
  shutdown(deadline?: number): Promise<void>;
};

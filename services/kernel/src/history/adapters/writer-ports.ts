import type { PoolClient } from 'pg';
import type { HistoryBarrier } from '../contract/index.ts';

type Tx = Pick<PoolClient, 'query'>;
type HistoryWriterPorts = Readonly<{
  lockAccessLifecycleHistoryHandoff(tx: Tx, barrier: HistoryBarrier): Promise<boolean>;
  lockHistorySdkCoverage(
    tx: Tx,
    barrier: HistoryBarrier,
    partition: number,
    epoch: number,
  ): Promise<{ state: 'covered'; cut: string } | { state: 'pending'; gap: string }>;
}>;

let installed: HistoryWriterPorts | undefined;

export function installHistoryWriterPorts(ports: HistoryWriterPorts) {
  if (
    installed &&
    (installed.lockAccessLifecycleHistoryHandoff !== ports.lockAccessLifecycleHistoryHandoff ||
      installed.lockHistorySdkCoverage !== ports.lockHistorySdkCoverage)
  )
    throw new TypeError('History writer custody already installed');
  installed = Object.freeze({ ...ports });
}

export function historyWriterPorts() {
  return installed;
}

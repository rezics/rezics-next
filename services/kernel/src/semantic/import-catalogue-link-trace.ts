import type { RelayProjectionObservation, RelayScheduleObservation } from '../events/relays.ts';

type Environment = Readonly<Record<string, string | undefined>>;

export function isImportCatalogueWalk(env: Environment = process.env): boolean {
  return (
    env.REZICS_WALK_IMPORT_CATALOGUE === '1' && Boolean(env.REZICS_WALK_STACK_SLOT) && env.NODE_ENV !== 'production'
  );
}

export function importCatalogueLinkTraceEnabled(env: Environment = process.env): boolean {
  return env.REZICS_WALK_TRACE_LINKS === '1' && isImportCatalogueWalk(env);
}

const tracePrefix = 'Reviewed link trace ';
const maxRelayRecords = 2_500;

export function writeImportCatalogueLinkTrace(entry: object): void {
  console.error(tracePrefix + JSON.stringify({ wallMs: Date.now(), ...entry }));
}

/** Keep only complete records from the private stack log's bounded tail. */
export function importCatalogueLinkTraceLines(tail: string, truncated: boolean): string {
  const lines = tail.split('\n');
  return lines
    .slice(truncated ? 1 : 0, -1)
    .filter((line) => line.startsWith(tracePrefix))
    .join('\n');
}

export function importCatalogueLinkRelayObservers(
  consumer: string,
  env: Environment = process.env,
  write: (entry: object) => void = writeImportCatalogueLinkTrace,
) {
  if (!importCatalogueLinkTraceEnabled(env)) return {};
  let records = 0;
  let nextEmptyScan = 0;
  return {
    observeSchedule(observation: RelayScheduleObservation) {
      if (observation.consumer !== consumer || records >= maxRelayRecords) return;
      if (observation.kind === 'scan' && observation.homes.length === 0) {
        if (observation.atMs < nextEmptyScan) return;
        nextEmptyScan = observation.atMs + 1_000;
      }
      records++;
      if (observation.kind === 'scan') {
        const { homes, ...scan } = observation;
        write({ ...scan, channel: 'schedule', homeCount: homes.length, homes: homes.slice(0, 5) });
        return;
      }
      write({ ...observation, channel: 'schedule' });
    },
    observeProjection(observation: RelayProjectionObservation) {
      if (observation.consumer !== consumer || records >= maxRelayRecords) return;
      records++;
      write({ ...observation, channel: 'projection' });
    },
  };
}

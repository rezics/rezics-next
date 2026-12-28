import type { Run } from './launcher-file';
import type { FootprintLoad } from './server';
import { subjectRoles } from './model';

export type OnlineEntry = Extract<FootprintLoad, { kind: 'ready' }>['page']['entries'][number];

// Compare only fields supplied by this import. Recorded time and revision are not activity facts.
export function runDifferences(
  original: { run: Run; deviceId?: string | undefined; softwareId?: string | undefined },
  record: OnlineEntry,
) {
  const expected = {
    targetId: original.run.targetId,
    deviceId: original.deviceId,
    softwareId: original.softwareId,
    platformId: undefined,
  };
  const changes: Array<(typeof subjectRoles)[number] | 'interval' | 'duration' | 'measurement' | 'progress'> = [];
  for (const role of subjectRoles) if (expected[role] !== record[role]) changes.push(role);
  if (record.startedAt !== original.run.startedAt || record.endedAt !== original.run.endedAt) changes.push('interval');
  if (record.durationSeconds !== original.run.durationSeconds) changes.push('duration');
  if (record.measurement !== 'process_elapsed') changes.push('measurement');
  if (record.progressSessionId) changes.push('progress');
  return changes;
}

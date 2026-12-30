import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import account from '../../src/access/restore-source-account.sql';
import position from '../../src/access/restore-source-position.sql';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { captureVaultGrant, captureVaultRevocation, type VaultGrantCapture } from './revocation.ts';
import { parseRecord, readRecord, requireEvidence, type RehearsalBaseline } from './evidence.ts';

type Grant = Omit<RehearsalBaseline, 'activeFrom' | 'deletion'>;
type Active = RehearsalBaseline & { active: VaultGrantCapture };

export async function capture(
  command: 'capture-grant' | 'capture-active' | 'capture-revoke',
  source: Pool,
  directory: string,
  env: (key: string) => string,
) {
  const save = (name: string, value: unknown) =>
    writeFile(join(directory, name), JSON.stringify(value) + '\n', { mode: 0o600, flag: 'wx' });
  if (command === 'capture-grant') {
    const original = await captureVaultGrant(source, env('RESTORE_GOVERNOR_ID'), env('RESTORE_READER_ID'));
    const point = await position.run(source, {});
    requireEvidence(point);
    const { database, systemIdentifier, sourceTimeline } = point;
    await save('grant.json', { database, systemIdentifier, sourceTimeline, original, capturedAt: point.inserted });
    return;
  }
  const before = parseRecord(await readRecord(join(directory, 'grant.json'))) as Grant;
  async function sourcePoint() {
    const point = await position.run(source, {});
    requireEvidence(
      point &&
        point.database === before.database &&
        point.systemIdentifier === before.systemIdentifier &&
        point.sourceTimeline === before.sourceTimeline,
    );
    return point;
  }
  if (command === 'capture-active') {
    // Read the lower WAL bound BEFORE either live observation. A later
    // receipt alone cannot show that the grant survived the backup.
    const { flushed: activeFrom } = await sourcePoint();
    const { governorId, readerId } = before.original;
    const active = await captureVaultGrant(source, governorId, readerId);
    requireEvidence(
      active.generation === before.original.generation &&
        active.epoch === before.original.epoch &&
        active.grantTransactionId === before.original.grantTransactionId &&
        BigInt(active.position) >= BigInt(before.original.position),
    );
    const accountId = env('RESTORE_FIRST_ERASURE_ID');
    const route = routeOf(accountId);
    requireEvidence(route !== null && accountId !== readerId && accountId !== governorId);
    const home = await account.run(source, { route, account_id: accountId });
    requireEvidence(home);
    await save('active.json', {
      ...before,
      activeFrom,
      active,
      deletion: { accountId, partition: partitionOf(route), ...home },
    });
    return;
  }
  const { active, ...baseline } = parseRecord(await readRecord(join(directory, 'active.json'))) as Active;
  const receipt = await captureVaultRevocation(source, active);
  const { inserted: revokedBy } = await sourcePoint();
  await save('exercise.json', { ...baseline, kind: 'exercise', receipt, revokedBy });
}

import type { Pool } from 'pg';
import { canInspectLiveAuthSource } from './live-custody.ts';
import { restoreDatabaseWithin } from './restore-progress.ts';
import { readAuthRelease } from './restore-release.ts';

/** The offline operator supplies its independent inventory and a read-only
 * connection. Service environment variables cannot select or repair a pin. */
export async function verifyLiveAuthInstallation(
  database: Pool,
  expected: {
    incarnation: string;
    systemIdentifier: string;
    timeline: number;
    database: string;
    admission: string | null;
  },
): Promise<boolean> {
  if (
    typeof expected.systemIdentifier !== 'string' ||
    !/^[1-9][0-9]{0,19}$/.test(expected.systemIdentifier) ||
    typeof expected.database !== 'string' ||
    !expected.database ||
    Buffer.byteLength(expected.database) > 63
  )
    return false;
  const deadline = Date.now() + 5000;
  const reader = restoreDatabaseWithin(database, deadline);
  if (!(await canInspectLiveAuthSource(reader).catch(() => false))) return false;
  const image = await readAuthRelease(
    reader,
    expected.admission ?? undefined,
    expected.admission === null ? expected.incarnation : undefined,
  ).catch(() => undefined);
  return (
    Date.now() < deadline &&
    image?.read_only === true &&
    image.generation === expected.incarnation &&
    image.timeline === expected.timeline &&
    image.database_identity === expected.systemIdentifier + '/' + expected.database
  );
}

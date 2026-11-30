import { planReads, platformRegistry } from '@rezics/composition';
import { mintReadTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { ZoneDirectoryPage } from './contract.ts';
import keys from './directory-keys.sql';
import { zoneReadable, zoneReadEligibility, zoneWithheld } from './eligibility.ts';
import { publicDocument, zonePublic, zoneReadTransaction, type ZoneReadDependencies } from './resource-reads.ts';
import { zoneResourceAccess } from './resource-access-port.ts';
import { readZoneHead, type ZoneHead } from './resource-store.ts';

export const ZONE_DIRECTORY_PATH = '/v1/zones/directory';
export const ZONE_DIRECTORY_MAX = 24;
const ORDER_VERSION = 1;
const FIRST_KEY = '00000000-0000-0000-0000-000000000000';
type DirectoryEntry = ZoneDirectoryPage['zones'][number];

function entry(row: ZoneHead): DirectoryEntry | undefined {
  if (row.visibility !== 'public' || !zoneReadable(row) || !row.configuration || !row.mounts) return;
  const index = row.configuration.pages.findIndex((page) => page.route === '');
  if (index < 0 || zoneWithheld(row, `/pages/${index}/route`) || zoneWithheld(row, `/pages/${index}/document`)) return;
  try {
    const plan = planReads(platformRegistry, publicDocument(row, index), { subject: null });
    if (Object.keys(plan.reads).length > 0) return;
  } catch (error) {
    // The ordinary page read conceals a document with a covered structural value.
    if (error instanceof ProblemError && error.code === 'not_found') return;
    throw error;
  }
  const { id, labels, primaryLanguage } = zonePublic(row);
  if (!Object.values(labels).some((label) => label?.trim())) return;
  return { id, labels, ...(primaryLanguage === undefined ? {} : { primaryLanguage }) };
}

/** A bounded public keyset walk. Every delivery uses current anonymous Zone Access at a single native read time. */
export async function readZoneDirectory(
  dependencies: ZoneReadDependencies,
  query: { limit?: number; cursor?: string },
  deadline: number,
): Promise<ZoneDirectoryPage> {
  const { pool, clock, tokens, access } = dependencies;
  const ports = dependencies.ports ?? zoneResourceAccess();
  const limit = query.limit ?? 12;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > ZONE_DIRECTORY_MAX)
    throw new ProblemError('invalid_request');
  const binding: ListCursorBinding = { route: `GET ${ZONE_DIRECTORY_PATH}`, viewer: null, query: { limit } };
  let after = FIRST_KEY;
  if (query.cursor !== undefined) {
    const cursor = await decodeListCursor(tokens, binding, query.cursor, clock());
    if (
      !cursor.ok ||
      cursor.after.length !== 1 ||
      typeof cursor.after[0] !== 'string' ||
      routeOf(cursor.after[0]) === null
    )
      throw new ProblemError('invalid_cursor');
    if (cursor.epoch !== ORDER_VERSION) throw new ProblemError('stale_cursor');
    after = cursor.after[0];
  }
  const candidates = await zoneReadTransaction(
    pool,
    (client) => keys.run(client, { after, limit: limit + 1 }),
    deadline,
    ports,
  );
  const considered = candidates.slice(0, limit);
  const checks = await Promise.all(
    considered.map((identity) =>
      ports.checkAction(
        access,
        { kind: 'anonymous' },
        'zone:read',
        {
          ...identity,
          eligibility: zoneReadEligibility(identity),
        },
        { pool, deadline },
      ),
    ),
  );
  return zoneReadTransaction(
    pool,
    async (client) => {
      const time = await mintReadTime(client, clock);
      const zones: DirectoryEntry[] = [];
      for (const [index, { route, id }] of considered.entries()) {
        ports.requireDeadline(deadline);
        const row = await readZoneHead(client, route, id);
        const projected = row && entry(row);
        if (projected && (await checks[index]!(client, time))) zones.push(projected);
      }
      const last = considered.at(-1);
      const next =
        candidates.length > limit && last
          ? await encodeListCursor(tokens, binding, { epoch: ORDER_VERSION, after: [last.id] }, clock())
          : null;
      return { zones, next };
    },
    deadline,
    ports,
  );
}

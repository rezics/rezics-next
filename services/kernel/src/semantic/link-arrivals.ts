import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { canonicalParameters, type CursorBinding } from '../tokens/cursor.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { PageCursorError } from './page.ts';
import readInboundArrivals from './read-inbound-arrivals.sql';
import type { statementAudience } from './statement-disclosure.ts';

const maximum = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const position = /^(?:0|[1-9][0-9]{0,18})$/;

/** Only the raw keyset changes. Every returned locator still needs the normal inverse disclosure checks. */
export async function readLinkArrivals(
  client: PoolClient,
  ring: KeyRing,
  selection: CursorBinding,
  audience: Awaited<ReturnType<typeof statementAudience>>,
  identity: { type: string; epoch: number; position: string; securityRevision: string },
  route: number,
  subject: string,
  property: string | null,
  limit: number,
  token: string,
) {
  if (
    audience.viewer_account === '00000000-0000-0000-0000-000000000000' ||
    !(property === 'schema:exampleOfWork' || property === 'schema:author') ||
    (property === 'schema:exampleOfWork'
      ? identity.type !== 'schema:Book'
      : identity.type !== 'schema:Person' && identity.type !== 'schema:Organization')
  )
    throw new PageCursorError('invalid');
  const binding = {
    route: 'subject.links.arrivals',
    viewer: audience.viewer_account,
    query: {
      selection: createHash('sha256').update(canonicalParameters(selection.parameters)).digest('base64url'),
      moderator: audience.viewer_moderator,
      security: identity.securityRevision,
      type: identity.type,
      limit,
    },
  };
  const { epoch } = identity;
  const now = new Date();
  async function complete(after: string, source: string, statement: string) {
    const sealed = await encodeListCursor(ring, binding, { epoch, after: [after, source, statement] }, now, {
      profile: 'arrivals',
    });
    return 'a_' + sealed;
  }
  // All ties in the receiver transaction at enrollment are already on the old side of the boundary.
  if (token === 'start')
    return { rows: [], next: null, checkpoint: await complete(identity.position, maximum, maximum), replay: undefined };
  const pending = token.startsWith('p_');
  if (!pending && !token.startsWith('a_')) throw new PageCursorError('invalid');
  const saved = await decodeListCursor(ring, binding, token.slice(2), now, {
    profile: pending ? 'search' : 'arrivals',
  });
  if (!saved.ok) throw new PageCursorError(saved.reason);
  if (saved.epoch !== epoch) throw new PageCursorError('stale');
  const [after, source, statement, through = identity.position] = saved.after;
  if (
    saved.after.length !== (pending ? 4 : 3) ||
    typeof after !== 'string' || !position.test(after) ||
    typeof through !== 'string' || !position.test(through) ||
    typeof source !== 'string' || !uuid.test(source) ||
    typeof statement !== 'string' || !uuid.test(statement) ||
    BigInt(after) > BigInt(through) ||
    BigInt(through) > BigInt(identity.position)
  )
    throw new PageCursorError('stale');
  const rows = await readInboundArrivals.run(client, {
    route,
    subject_id: subject,
    property,
    epoch,
    through,
    after_position: after,
    after_source: source,
    after_statement: statement,
    page_limit: limit + 1,
  });
  async function resume(from: string, holder: string, candidate: string) {
    const sealed = await encodeListCursor(
      ring,
      binding,
      { epoch, after: [from, holder, candidate, through] },
      now,
      { profile: 'search' },
    );
    return 'p_' + sealed;
  }
  // A holder may require several translator pages. Renew the same range, including its original
  // upper bound, without consuming any of it or treating a later delivery as part of this visit.
  const replay = rows.length ? await resume(after, source, statement) : undefined;
  if (rows.length > limit) {
    const last = rows[limit - 1]!;
    const next = await resume(last.position, last.subject, last.statement);
    return { rows: rows.slice(0, limit), next, checkpoint: next, replay };
  }
  // Deliveries after this snapshot always have a larger position. Keeping the last examined key
  // makes unrelated activity on the home invisible to repeated reads and owner acknowledgement.
  const last = rows.at(-1);
  const checkpoint = last
    ? await complete(last.position, last.subject, last.statement)
    : pending
      ? await complete(after, source, statement)
      : token;
  return { rows, next: null, checkpoint, replay };
}

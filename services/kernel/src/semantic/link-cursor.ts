import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import { canonicalParameters, type CursorBinding } from '../tokens/cursor.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import type { LinkKey } from './link-window.ts';
import orderAnchor from './link-order-anchor.sql';
import privateAnchor from './private-link-order-anchor.sql';
import { PageCursorError } from './page.ts';
import type { statementAudience } from './statement-disclosure.ts';

const nil = '00000000-0000-0000-0000-000000000000';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const digest = (text: string) => createHash('sha256').update(text).digest('base64url');
const timed = { profile: 'search' } as const;

/** A raw boundary may contain undisclosed IDs or a name. Use the timed,
 * confidential profile even for anonymous visits. A graph can change page size
 * when opening its normal stream. Every selection parameter stays bound. */
export function linkCursor(
  ring: KeyRing,
  selection: CursorBinding,
  audience: Awaited<ReturnType<typeof statementAudience>>,
  epoch: number,
) {
  const params = selection.parameters;
  const binding = {
    route: selection.operation,
    viewer: audience.viewer_account === nil ? null : audience.viewer_account,
    query: { selection: digest(canonicalParameters(params)), moderator: audience.viewer_moderator },
  };
  return {
    write(after: LinkKey, locator?: string) {
      // Chapter discovery can carry two nested continuations and a page of
      // witnesses. Bound each key independently of external URI or ordinal size.
      const [order, other, statement] = after;
      const compact = Buffer.byteLength(JSON.stringify(order)) > 96;
      // Only a projected cross-property row needs its extra address. Private
      // rows are already keyed by the exact candidate on its holder's route.
      const position = compact ? [digest(order), other, statement, locator ?? '0'] : after;
      return encodeListCursor(ring, binding, { epoch, after: position }, new Date(), timed);
    },
    async read(client: PoolClient, token: string): Promise<LinkKey> {
      const decoded = await decodeListCursor(ring, binding, token, new Date(), timed);
      if (!decoded.ok) throw new PageCursorError(decoded.reason);
      if (decoded.epoch !== epoch) throw new PageCursorError('stale');
      const [order, other, statement, locator] = decoded.after;
      if (
        typeof order !== 'string' ||
        typeof other !== 'string' ||
        typeof statement !== 'string' ||
        !uuid.test(other) ||
        !uuid.test(statement) ||
        (params.property === null && !order)
      )
        throw new PageCursorError('invalid');
      if (decoded.after.length === 3) return [order, other, statement];
      if (decoded.after.length !== 4 || typeof locator !== 'string' || !/^[0-9]{1,19}$/.test(locator))
        throw new PageCursorError('invalid');
      const inbound = selection.operation === 'subject.links';
      const subject = String(params.subject);
      const rows = await orderAnchor.run(client, {
        inbound,
        locator,
        route: routeOf(subject)!,
        subject_id: subject,
        context_id: String(params.context ?? GLOBAL_SUBJECT_CONTEXT),
        property: String(params.property ?? ''),
        filter_value: String(params.filter ?? nil),
        other,
        statement,
      });
      for (const row of rows)
        if (row.order_key && digest(row.order_key) === order) return [row.order_key, other, statement];
      if (binding.viewer && other !== nil && !params.qualifierProperty) {
        const holder = inbound ? other : subject;
        const anchor = await privateAnchor.run(client, {
          inbound,
          route: routeOf(holder)!,
          subject_id: holder,
          target_id: inbound ? subject : other,
          candidate_id: statement,
          property: String(params.property ?? ''),
          account_id: binding.viewer,
          moderator: audience.viewer_moderator,
        });
        if (anchor?.order_key && digest(anchor.order_key) === order) return [anchor.order_key, other, statement];
      }
      // An order change or withdrawal must never advance from a different key.
      throw new PageCursorError('stale');
    },
  };
}

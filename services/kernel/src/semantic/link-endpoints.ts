import { LINK_KEYS_CHANGED } from './events.ts';
import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { routeOf } from '../route/route.ts';
import endpoints from './link-endpoints.sql';
import { labelOrderKey } from './link-keys.ts';

type LinkEndpoint = { type: string; revision: number; name: string };

export function endpointInput(requests: readonly { id: string; named: boolean }[]) {
  const points = new Map<string, boolean>();
  for (const { id, named } of requests) points.set(id, named || !!points.get(id));
  if (points.size > 200) throw new RangeError('A link page accepts at most 200 endpoints');
  return { points: jsonParameter([...points].map(([id, named]) => ({ route: routeOf(id)!, id, named }))) };
}

export async function readLinkEndpoints(pool: Pool, requests: readonly { id: string; named: boolean }[]) {
  const result = new Map<string, LinkEndpoint>();
  if (!requests.length) return result;
  for (const row of await endpoints.run(pool, endpointInput(requests))) {
    if (row.id && row.type && row.revision && row.visibility === 'visible' && !row.redirect)
      result.set(row.id, {
        type: row.type,
        revision: row.revision,
        name: labelOrderKey(row.labels as Record<string, string>),
      });
  }
  return result;
}

/** Installation can race a previous walk past this address. Each committed positive
 * split copy owes one exact recheck. No key value, selection or permission travels. */
export type LinkCopy = {
  holder: string;
  target: string | null;
  statement: string;
  property: string;
  filter: string;
  context: string;
  suppressed: boolean;
};

export function installedKeys(
  copy: LinkCopy,
  side: 'inbound' | 'outbound',
  revision: number,
  security: number,
  cause: 'date' | 'type',
) {
  const subject = side === 'inbound' ? copy.target! : copy.holder;
  return {
    type: LINK_KEYS_CHANGED,
    subject,
    data: {
      subject,
      direction: side === 'inbound' ? 'holder' : 'target',
      cause,
      installed: copy,
      revision,
      security_revision: security,
      cursor: [],
    },
  };
}

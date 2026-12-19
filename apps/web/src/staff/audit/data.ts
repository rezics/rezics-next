import type { KernelClient, StaffAuditPage, StaffAuditQuery } from '@rezics/client';
import * as v from 'valibot';
import { auditTarget } from '../address';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { routedId } from '../../accounts/resource-access/data';

const id = v.pipe(
  v.string(),
  v.check((value) => routedId(value)),
);
const cursor = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9_-]{1,4096}$/));
const instant = v.pipe(
  v.string(),
  v.maxLength(40),
  v.check((value) => Number.isFinite(Date.parse(value))),
);
const target = v.pipe(v.string(), v.regex(auditTarget));
const action = v.pipe(v.string(), v.regex(/^[a-z][a-z_.:-]{1,80}$/));
const handle = v.nullable(v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/i)));
const querySchema = v.strictObject({
  limit: v.picklist([4, 20]),
  actorId: v.optional(id),
  targetId: v.optional(target),
  action: v.optional(action),
  from: v.optional(instant),
  until: v.optional(instant),
  cursor: v.optional(cursor),
});
const pageSchema = v.strictObject({
  viewerId: id,
  items: v.pipe(
    v.array(
      v.strictObject({
        actorId: id,
        actorHandle: handle,
        targetId: target,
        targetHandle: handle,
        action,
        at: instant,
        result: v.picklist(['recorded', 'unchanged', 'accepted']),
        reason: v.nullable(v.pipe(v.string(), v.maxLength(1000))),
        subjectRole: v.nullable(v.picklist(['owner', 'member'])),
        role: v.nullable(v.pipe(v.string(), v.maxLength(128))),
        permissions: v.pipe(v.array(v.pipe(v.string(), v.maxLength(128))), v.maxLength(8)),
        omitted: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(1000)),
        tier: v.nullable(v.picklist(['ordinary', 'trusted', 'service'])),
        revision: v.nullable(v.pipe(v.string(), v.regex(/^[0-9]{1,20}$/))),
      }),
    ),
    v.maxLength(20),
  ),
  next: v.nullable(cursor),
});

export function parseAuditQuery(input: unknown): StaffAuditQuery {
  const data = v.parse(querySchema, input);
  if (data.from && data.until && Date.parse(data.from) >= Date.parse(data.until)) throw new Error('Invalid date range');
  return {
    limit: data.limit,
    ...(data.actorId && { actorId: data.actorId }),
    ...(data.targetId && { targetId: data.targetId }),
    ...(data.action && { action: data.action }),
    ...(data.from && { from: data.from }),
    ...(data.until && { until: data.until }),
    ...(data.cursor && { cursor: data.cursor }),
  };
}

export type Activity = StaffAuditPage['items'][number];
export type AuditResult = { state: 'ready'; page: StaffAuditPage } | { state: 'denied' | 'unavailable' | 'invalid' };

export async function loadAudit(
  client: KernelClient,
  authorization: string,
  query: StaffAuditQuery,
  signal: AbortSignal,
): Promise<AuditResult> {
  try {
    const response = await withVerificationDeadline(
      (deadline) =>
        client.platform.staff.audit.get({
          headers: { authorization },
          fetch: { cache: 'no-store', signal: deadline },
          query,
        }),
      signal,
    );
    if ([401, 403, 404].includes(response.status)) return { state: 'denied' };
    if (response.status === 400) return { state: 'invalid' };
    const page = response.data;
    if (
      response.status !== 200 ||
      response.error ||
      !v.is(pageSchema, page) ||
      page.items.length > Number(query.limit ?? 20) ||
      page.next === query.cursor ||
      page.items.some(
        (item) =>
          (query.actorId && item.actorId !== query.actorId) ||
          (query.targetId && item.targetId !== query.targetId) ||
          (query.action && item.action !== query.action) ||
          (query.from && Date.parse(item.at) < Date.parse(query.from)) ||
          (query.until && Date.parse(item.at) >= Date.parse(query.until)) ||
          (item.reason !== null && !item.action.startsWith('access.agent-verification.')),
      )
    )
      return { state: 'unavailable' };
    return { state: 'ready', page };
  } catch {
    return { state: 'unavailable' };
  }
}

import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { readPublicationPolicy } from '../../../src/content/publication-policy.ts';

export type NativeHttpKernel = { handle(request: Request): Promise<Response> };
export type NativeHttpActor = { bearer: string };
export type NativeDiscussionPlace = {
  policyId: string;
  realmId: string;
};

type JsonObject = Record<string, unknown>;

function originOf(origin: string): string {
  return origin.replace(/\/$/, '');
}

function jsonObject(value: unknown, label: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new TypeError(`${label} is not an object`);
  return value as JsonObject;
}

function stringField(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError(`${label} is missing`);
  return value;
}

async function command<T>(
  kernel: NativeHttpKernel,
  actor: NativeHttpActor,
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  body: unknown,
  origin: string,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; value: T | null; text: string }> {
  const request = new Request(`${originOf(origin)}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${actor.bearer}`,
      'content-type': 'application/json',
      'idempotency-key': JSON.stringify(crypto.randomUUID()),
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const response = await kernel.handle(request);
  const text = await response.text();
  let value: T | null = null;
  if (response.ok && response.status !== 204 && text.length > 0) value = JSON.parse(text) as T;
  return { status: response.status, value, text };
}

async function expectCreated<T>(
  result: { status: number; value: T | null; text: string },
  status: number,
  detail: string,
): Promise<T> {
  if (result.status !== status || result.value === null)
    throw new Error(`${detail} failed (${result.status}): ${result.text}`);
  return result.value;
}

/** Ordinary grant command with a durable receipt. Identity-only SQL rows are not a substitute.
 * The receipt key is the exact grant intent so a later identical POST replays instead of
 * inserting a second row. Access maps that unique conflict to 403, not 409. */
export async function grantAccountActions(
  kernel: NativeHttpKernel,
  grantor: NativeHttpActor,
  resource: { route: number; id: string },
  accountId: string,
  actions: readonly string[],
  origin = 'https://content.test',
): Promise<void> {
  for (const action of actions) {
    const result = await command(
      kernel,
      grantor,
      'POST',
      '/v1/grants',
      {
        resource,
        subject: { kind: 'account', id: accountId },
        actions: [action],
        valid: '(,)',
      },
      origin,
      {
        'idempotency-key': JSON.stringify(`accounts.grant:${resource.route}:${resource.id}:${accountId}:${action}`),
      },
    );
    if (result.status !== 201 && result.status !== 409)
      throw new Error(`Grant ${action} on ${resource.id} failed (${result.status}): ${result.text}`);
  }
}

/** Realm and subject creation on the Global Context. Fixture creators that provision native
 * sources receive these as ordinary receipts, the same way the media fixtures grant them. */
export const NATIVE_CREATION_ACTIONS = ['realm:create', 'subject:create'] as const;

export async function grantNativeCreationAuthority(
  kernel: NativeHttpKernel,
  grantor: NativeHttpActor,
  accountId: string,
  origin = 'https://content.test',
): Promise<void> {
  await grantAccountActions(kernel, grantor, resourceOf(GLOBAL_CONTEXT), accountId, NATIVE_CREATION_ACTIONS, origin);
}

function resourceOf(id: string): { route: number; id: string } {
  const route = routeOf(id);
  if (route === null) throw new TypeError(`Ungrantable resource id ${id}`);
  return { route, id };
}

/** Create the Realm through the mounted API and resolve its discussion policy for fixture evidence. */
export async function provisionNativeDiscussionPlace(
  kernel: NativeHttpKernel,
  pool: Pool,
  creator: NativeHttpActor,
  options: {
    label: string;
    origin?: string;
    realmVisibility?: 'public' | 'protected';
  },
): Promise<NativeDiscussionPlace> {
  const origin = options.origin ?? 'https://content.test';
  const { label, realmVisibility = 'public' } = options;
  const result = await expectCreated(
    await command<{ realm: { realmId: string } }>(
      kernel,
      creator,
      'POST',
      '/v1/realms',
      {
        title: `${label} Realm`,
        summary: `${label} fixture`,
        visibility: realmVisibility,
        contextId: GLOBAL_CONTEXT,
      },
      origin,
    ),
    201,
    `${label} Realm creation`,
  );
  const realm = jsonObject(result.realm, `${label} Realm`);
  const realmId = stringField(realm.realmId, `${label} Realm id`);
  const policyId = await readPublicationPolicy(pool, { placeId: realmId, kind: 'discussion' }, Date.now() + 10_000);
  if (!policyId) throw new Error(`${label} Realm discussion policy is missing`);
  return { policyId, realmId };
}

export function grantResource(id: string): { route: number; id: string } {
  return resourceOf(id);
}

/** Public Realm posting still needs current member evidence even when standing admits participate. */
export async function installRealmMember(
  pool: Pool,
  realmId: string,
  accountId: string,
  instant = new Date().toISOString(),
): Promise<void> {
  const realmRoute = routeOf(realmId);
  const accountRoute = routeOf(accountId);
  if (realmRoute === null || accountRoute === null) throw new TypeError('Realm membership ids must be routed');
  // A later Realm ban must be able to enqueue removal for this exact account home.
  const reservationId = newId(accountRoute);
  const transactionId = randomUUID();
  await pool.query(
    `INSERT INTO community.realm_member
       (route,realm_id,account_id,role,valid,reservation_id,transaction_id)
     SELECT $1,$2,$3,'member',tstzrange($4::timestamptz,NULL,'[)'),$5,$6
     WHERE NOT EXISTS (
       SELECT 1 FROM community.realm_member
       WHERE route=$1 AND realm_id=$2 AND account_id=$3 AND valid @> $4::timestamptz
     )`,
    [realmRoute, realmId, accountId, instant, reservationId, transactionId],
  );
  await pool.query(
    `INSERT INTO access.membership_inverse
       (route,account_id,kind,group_id,reservation_id,transaction_id,source_transaction_id)
     VALUES ($1,$2,'realm',$3,$4,$5,$5)
     ON CONFLICT (route,account_id,kind,group_id) DO NOTHING`,
    [accountRoute, accountId, realmId, reservationId, transactionId],
  );
}

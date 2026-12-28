import { validCursor, validMutation } from '@rezics/account-sync/core';
import { companionOrigins, companionPath } from '@rezics/account-sync/identity';
import { companionAreas, syncLimits, type SyncMutation } from '@rezics/operations/account-sync';
import { kernelClient } from '../kernel/client';
import { boundedBytes, rawJson } from '../security/bounded-body';
import { configured, type SessionEnv } from '../session/client';
import { cookie, SESSION_COOKIE, sessionStoreName, validId } from '../session/cookies';
import { isAllowedSiteOrigin } from '../session/csrf';

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
const refuse = (status: number) => new Response(null, { status, headers });
type Input = {
  action: 'session' | 'read' | 'write';
  owner?: string;
  proof?: string;
  key?: string;
  mutation?: SyncMutation;
  cursor?: string;
};

// Extension pages have their own exact Origin. Keep the website's ordinary CSRF contract
// separate. The only foreign-origin capability here is a single private application shelf.
export async function companionRequest(request: Request, env: Partial<SessionEnv>) {
  const url = new URL(request.url);
  const from = request.headers.get('origin');
  const area = companionAreas.find((candidate) => companionOrigins[candidate] === from);
  if (
    !area ||
    request.method !== 'POST' ||
    url.pathname !== companionPath ||
    url.search ||
    request.headers.has('authorization') ||
    request.headers.get('X-REZICS-Companion') !== '1' ||
    request.headers.get('content-type') !== 'application/json' ||
    !isAllowedSiteOrigin(request, url.origin, env.SITE_ORIGINS) ||
    (env.PUBLIC_ORIGIN && url.origin !== env.PUBLIC_ORIGIN.replace(/\/$/, ''))
  )
    return refuse(403);
  if (!configured(env)) return refuse(503);
  const id = cookie(request, SESSION_COOKIE);
  if (!validId(id)) return refuse(401);
  let data: Input;
  try {
    data = rawJson(await boundedBytes(request, 2 * syncLimits.bytes + 8192)) as Input;
    if (!data || !['session', 'read', 'write'].includes(data.action)) return refuse(400);
  } catch (error) {
    return refuse(error instanceof RangeError ? 413 : 400);
  }
  try {
    const subject = env.SESSIONS.idFromName(sessionStoreName(request, id, env));
    const session = await env.SESSIONS.get(subject).credential();
    if (session.status !== 'active') return refuse(session.status === 'absent' ? 401 : 503);
    const owner = session.subject;
    const encoder = new TextEncoder();
    const context = encoder.encode(JSON.stringify([companionPath, url.origin, area, owner]));
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(session.csrfToken),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    );
    if (data.action === 'session') {
      const signature = await crypto.subtle.sign('HMAC', key, context);
      const proof = btoa(String.fromCharCode(...new Uint8Array(signature)));
      return Response.json({ owner, proof }, { headers });
    }
    if (
      data.owner !== owner ||
      typeof data.proof !== 'string' ||
      !/^[a-zA-Z0-9+/]{43}=$/.test(data.proof) ||
      !(await crypto.subtle.verify(
        'HMAC',
        key,
        Uint8Array.from(atob(data.proof), (c) => c.charCodeAt(0)),
        context,
      ))
    )
      return refuse(401);

    const api = kernelClient('en', 'Bearer ' + session.accessToken)
      .accounts({ accountId: owner })
      ['application-data'].sync({ area });
    if (data.action === 'read') {
      if (data.cursor !== undefined && !validCursor(data.cursor)) return refuse(400);
      const result = await api.get({
        query: data.cursor ? { cursor: data.cursor } : {},
        fetch: { signal: request.signal, cache: 'no-store' },
      });
      return result.data ? Response.json(result.data, { headers }) : refuse(result.status || 502);
    }
    if (!data.mutation || !validMutation(data.key, data.mutation)) return refuse(400);
    const result = await api.put(data.mutation, {
      headers: { 'idempotency-key': JSON.stringify(data.key) },
      fetch: { signal: request.signal },
    });
    return result.data
      ? Response.json({ generation: result.data.generation }, { headers })
      : refuse(result.status || 502);
  } catch {
    return refuse(503);
  }
}

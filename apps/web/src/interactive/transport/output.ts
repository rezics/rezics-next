import type { InteractiveAdmission } from '@rezics/operations/interactive-post';
import { verifiedMediaBody } from '../../media/index.ts';
import { interactiveHeaders } from './document.ts';
import { redeem, type InteractiveEnv } from './tickets.ts';

async function output(env: InteractiveEnv, decision: InteractiveAdmission) {
  const { byteCount, key, sha256 } = decision;
  if (env.MEDIA && !(env.LOCAL_MEDIA_ORIGIN && env.LOCAL_MEDIA_TOKEN)) {
    const object = await env.MEDIA.get(key);
    return object ? verifiedMediaBody(object, decision) : null;
  }
  if (!env.LOCAL_MEDIA_ORIGIN || !env.LOCAL_MEDIA_TOKEN) return null;
  const origin = new URL(env.LOCAL_MEDIA_ORIGIN);
  if (origin.origin !== env.LOCAL_MEDIA_ORIGIN || origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1')
    return null;
  const response = await fetch(origin.origin + '/_local/media/' + key, {
    redirect: 'manual',
    cache: 'no-store',
    headers: {
      'x-local-media-key': env.LOCAL_MEDIA_TOKEN,
      'x-interactive-size': String(byteCount),
      'x-interactive-sha256': sha256,
    },
  });
  if (
    response.status !== 200 ||
    !response.body ||
    response.headers.has('content-encoding') ||
    response.headers.get('content-type') !== 'application/octet-stream' ||
    response.headers.get('content-length') !== String(byteCount)
  ) {
    await response.body?.cancel();
    return null;
  }
  return verifiedMediaBody({ size: byteCount, body: response.body }, decision);
}

/** Accessible through the named service binding and the local loopback renderer only. */
export async function openInteractive(env: InteractiveEnv, site: string, renderer: string, ticket: string) {
  try {
    const decision = await redeem(env, site, renderer, ticket);
    const body = await output(env, decision);
    if (!body) return null;
    const headers = interactiveHeaders(site, decision.scriptHashes, decision.styleHashes);
    return new Response(body, { headers });
  } catch {
    // Never send a session error, object locator, or authorization decision across this boundary.
    return null;
  }
}

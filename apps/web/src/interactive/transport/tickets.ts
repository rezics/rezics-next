import { InteractiveLaunchSchema } from '@rezics/operations/interactive-post';
import { Value } from 'typebox/value';
import { dependencyUnavailable, notFound, problem } from '../../media/kernel.ts';
import type { SessionEnv } from '../../session/client.ts';
import { randomId, selectSiteSession, validId } from '../../session/cookies.ts';
import { isAllowedSiteOrigin } from '../../session/csrf.ts';
import { sessionSubject } from '../../session/request.ts';
import { admit, input } from './kernel.ts';
import { siteAction } from './site.ts';

export type InteractiveEnv = Partial<SessionEnv> & {
  MEDIA?: Pick<R2Bucket, 'get'>;
  LOCAL_MEDIA_ORIGIN?: string;
  LOCAL_MEDIA_TOKEN?: string;
};

const ticketName = (ticket: string) => 'interactive-post:' + ticket;

export async function issue(request: Request, env: InteractiveEnv, authorization: string) {
  const site = new URL(request.url).origin;
  const renderer = env.INTERACTIVE_RENDERER_ORIGIN;
  const action = siteAction(site, env);
  if (!renderer || !action || !env.SESSIONS || !env.KERNEL_ORIGIN) throw dependencyUnavailable(503);
  // A launch can only refer back to a live Website session. API callers use the ordinary operation proxy.
  const session = selectSiteSession(request, env);
  const subject = sessionSubject(request);
  if (
    request.headers.has('authorization') ||
    !subject ||
    session.status !== 'selected' ||
    !isAllowedSiteOrigin(request, request.headers.get('origin'), env.SITE_ORIGINS)
  )
    throw notFound();
  const target = await input(request, 'launch');
  if (!Value.Check(InteractiveLaunchSchema, target)) throw problem(400, 'invalid_request', 'Invalid Request');
  const decision = await admit(env.KERNEL_ORIGIN, authorization, target, request.signal);
  const ticket = randomId();
  const object = env.SESSIONS.get(env.SESSIONS.idFromName(ticketName(ticket)));
  await object.create({
    kind: 'interactive-post',
    expiresAt: Date.now() + 30_000,
    sessionObject: env.SESSIONS.idFromName(session.name).toString(),
    subject,
    site,
    renderer,
    target,
    packageVersionId: decision.packageVersionId,
    sha256: decision.sha256,
  });
  return Response.json(
    { ticket, action },
    {
      headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
    },
  );
}

/** The caller is the renderer service binding. Consume before borrowing a fresh credential from the issuing session. */
export async function redeem(env: InteractiveEnv, site: string, renderer: string, ticket: string) {
  if (
    !validId(ticket) ||
    !env.SESSIONS ||
    !env.KERNEL_ORIGIN ||
    renderer !== env.INTERACTIVE_RENDERER_ORIGIN ||
    !siteAction(site, env) ||
    !isAllowedSiteOrigin(new Request(site), site, env.SITE_ORIGINS)
  )
    throw notFound();
  const object = env.SESSIONS.get(env.SESSIONS.idFromName(ticketName(ticket)));
  const intent = await object.takeInteractiveTicket(site, renderer);
  if (!intent || intent.expiresAt <= Date.now()) throw notFound();
  const session = env.SESSIONS.get(env.SESSIONS.idFromString(intent.sessionObject));
  const current = await session.interactiveCredential();
  if (current.status !== 'active' || current.subject !== intent.subject) throw notFound();
  const decision = await admit(
    env.KERNEL_ORIGIN,
    'Bearer ' + current.accessToken,
    intent.target,
    AbortSignal.timeout(10_000),
  );
  if (
    intent.expiresAt <= Date.now() ||
    decision.packageVersionId !== intent.packageVersionId ||
    decision.sha256 !== intent.sha256
  )
    throw notFound();
  return decision;
}

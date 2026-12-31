import { privateWebp } from '../../media/index.ts';
import { dependencyUnavailable, notFound, problem, problemResponse } from '../../media/kernel.ts';
import { viewerCredential } from '../../session/request.ts';
import { interactiveApi, reviewCover } from './kernel.ts';
import { issue, type InteractiveEnv } from './tickets.ts';

/** The website media prelude has already checked the issuing origin, session and CSRF proof. */
export async function interactiveRequest(request: Request, env: InteractiveEnv) {
  try {
    const url = new URL(request.url);
    const operation = /^\/media\/interactive\/([A-Za-z]+)$/.exec(url.pathname)?.[1];
    const origin = request.headers.get('origin');
    if (!operation || url.search || (origin !== null && origin !== url.origin)) throw notFound();
    if (request.method !== 'POST') {
      const refused = problemResponse(problem(405, 'invalid_request', 'Invalid Request'), { allow: 'POST' });
      return request.method === 'HEAD' ? new Response(null, refused) : refused;
    }
    if (!env.KERNEL_ORIGIN) throw dependencyUnavailable(503);
    const authorization = viewerCredential(request);
    if (!authorization) throw problem(401, 'authentication_required', 'Authentication Required');
    if (operation === 'cover') {
      const decision = await reviewCover(request, env.KERNEL_ORIGIN, authorization);
      return await privateWebp(env, decision);
    }
    return operation === 'launch'
      ? await issue(request, env, authorization)
      : await interactiveApi(request, env.KERNEL_ORIGIN, authorization, operation);
  } catch (error) {
    return problemResponse(error);
  }
}

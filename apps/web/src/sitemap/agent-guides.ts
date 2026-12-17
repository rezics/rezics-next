import { validatePublicOrigin } from '../shell/origin.ts';

export type AgentGuideEnv = {
  PUBLIC_ORIGIN?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
};

const skill = /^\/agents\/skills\/rezics-[a-z][a-z0-9-]{0,55}\/SKILL\.md$/;

// Static assets normally answer directly. When a navigation reaches the Worker first,
// resolve only public guide paths before the site applies the reader's locale.
export async function agentGuideResponse(request: Request, pathname: string, env: AgentGuideEnv) {
  let type: string;
  if (pathname === '/llms.txt') type = 'text/plain';
  else if (pathname === '/agents/index.json') type = 'application/json';
  else if (pathname === '/agents/README.md' || skill.test(pathname)) type = 'text/markdown';
  else return undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });

  const unavailable = () => new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });
  if (!env.ASSETS) return unavailable();
  try {
    const url = new URL(pathname, validatePublicOrigin(env.PUBLIC_ORIGIN, request.url));
    const asset = await env.ASSETS.fetch(new Request(url, { method: request.method, redirect: 'manual' }));
    if (asset.status !== 200 || asset.headers.get('content-type')?.startsWith('text/html')) {
      await asset.body?.cancel();
      if (asset.status === 404) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      return unavailable();
    }
    if (request.method === 'HEAD') await asset.body?.cancel();
    return new Response(request.method === 'HEAD' ? null : asset.body, {
      headers: {
        'content-type': type + '; charset=utf-8',
        'cache-control': 'public, max-age=0, must-revalidate',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return unavailable();
  }
}

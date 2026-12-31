import { readBoundedBytes } from '../../security/bounded-body.ts';
import { failedLaunch } from './document.ts';
import { siteAction, type InteractiveOrigins } from './site.ts';

type Open = (site: string, renderer: string, ticket: string) => Promise<Response | null>;

type RendererEnv = {
  INTERACTIVE_RENDERER_ORIGIN: string;
  SITE_ORIGINS: string;
  LAUNCHES_10S: Pick<RateLimit, 'limit'>;
  DELIVERY: { open: Open };
};

const reject = () => new Response(null, { status: 404, headers: { 'cache-control': 'private, no-store' } });

async function readTicket(request: Request) {
  // A single unescaped URL-safe ticket field, even when the transport omits Content-Length.
  const length = request.headers.get('content-length');
  if (!request.body || (length !== null && length !== '50')) return;
  const bytes = await readBoundedBytes(request, 50).catch(() => undefined);
  if (!bytes || bytes.length !== 50) return;
  return /^ticket=([a-zA-Z0-9_-]{43})$/.exec(String.fromCharCode(...bytes))?.[1];
}

export async function renderInteractive(request: Request, env: InteractiveOrigins, open: Open) {
  const renderer = env.INTERACTIVE_RENDERER_ORIGIN;
  const headers = request.headers;
  const site = headers.get('origin');
  if (
    !site ||
    !renderer ||
    request.method !== 'POST' ||
    request.url !== siteAction(site, env) ||
    headers.get('sec-fetch-site') !== 'cross-site' ||
    headers.get('sec-fetch-mode') !== 'navigate' ||
    headers.get('sec-fetch-dest') !== 'iframe' ||
    headers.has('authorization') ||
    headers.has('content-encoding') ||
    headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/x-www-form-urlencoded'
  )
    return reject();

  try {
    const ticket = await readTicket(request);
    if (!ticket) return reject();
    const document = await open(site, renderer, ticket);
    if (document) return document;
  } catch {
    // Service and authorization failures share a single safe signal in the fresh frame.
  }
  return failedLaunch(site);
}

export default {
  fetch(request: Request, env: RendererEnv) {
    return renderInteractive(request, env, async (site, renderer, ticket) => {
      const key = request.headers.get('cf-connecting-ip');
      if (!key || !(await env.LAUNCHES_10S.limit({ key })).success) return null;
      return env.DELIVERY.open(site, renderer, ticket);
    });
  },
};

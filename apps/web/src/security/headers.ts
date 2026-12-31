import { developmentSites } from '../../../../scripts/development-sites.ts';
import { siteAction, type InteractiveOrigins } from '../interactive/transport/site.ts';

/** Vite's build-time marker is replaced with the request nonce in development only. */
export const viteNonceMarker = '__REZICS_VITE_NONCE__';

// Puck 0.23's drag overlay and srcdoc preview styles, plus dnd-kit's root style, have no nonce hook.
const inlineStyleExceptionPaths = [
  '/en/curate/presentation',
  '/zh-Hant/curate/presentation',
  '/zh-Hans/curate/presentation',
  '/ja/curate/presentation',
  '/ko/curate/presentation',
  '/de/curate/presentation',
  '/fr/curate/presentation',
  '/es/curate/presentation',
] as const;

function allowsInlineStyles(pathname: string): boolean {
  return inlineStyleExceptionPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function securityHeaders(
  request: Request,
  nonce: string,
  issuer: string,
  development = false,
  documentType: 'standalone' | 'app' = 'standalone',
  origins?: InteractiveOrigins,
): Headers {
  const url = new URL(request.url);
  const websocket = new URL(url.origin);
  websocket.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const authOrigin = issuer ? ` ${new URL(issuer).origin}` : '';
  const styleSource = allowsInlineStyles(url.pathname)
    ? "style-src 'self' 'unsafe-inline'"
    : `style-src 'self' 'nonce-${nonce}'`;
  // In-app navigation to a Subject gallery retains the initial document's policy.
  const gallery = documentType === 'app' ? ' https://www.youtube-nocookie.com/embed/' : '';
  const paymentMethods = /^\/(?:(?:de|en|es|fr|ja|ko|zh-Hans|zh-Hant)\/)?settings\/payment-methods\/?$/u.test(
    url.pathname,
  );
  const stripeScripts = paymentMethods ? ' https://js.stripe.com https://*.js.stripe.com' : '';
  const stripeFrames = paymentMethods ? `${stripeScripts} https://hooks.stripe.com` : '';
  const stripeConnect = paymentMethods ? ' https://api.stripe.com' : '';
  const action = documentType === 'app' && origins ? siteAction(url.origin, origins) : undefined;
  const interactive = action ? ' ' + action : '';
  const frameSource = `frame-src https://challenges.cloudflare.com${gallery}${stripeFrames}${interactive}`;
  const previewImages =
    development && /^\/(?:[a-z]{2}(?:-[A-Za-z]+)?\/)?zones\/preview\//u.test(url.pathname)
      ? ` ${developmentSites.storybookMedia}`
      : '';
  const policy = [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${stripeScripts}`,
    styleSource,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' blob: data:${previewImages}`,
    "media-src 'self' blob:",
    "worker-src 'self'",
    `connect-src 'self'${development ? ` ${websocket.origin}` : ''}${stripeConnect}`,
    frameSource,
    `form-action 'self'${authOrigin}${interactive}`,
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
  const headers = new Headers({
    'content-security-policy': policy,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    // Client navigation to Check ISBN or Geography retains the first document's policy.
    'permissions-policy': `camera=(${documentType === 'app' ? 'self' : ''}), microphone=(), geolocation=(self), payment=(), usb=()`,
    'cross-origin-opener-policy': 'same-origin',
  });
  if (url.protocol === 'https:') headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  return headers;
}

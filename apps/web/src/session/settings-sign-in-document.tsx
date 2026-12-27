import { pairingPrefix, pairingStorageKey } from '../accounts/publishing/pairing';
import { renderToStaticMarkup } from 'react-dom/server';
import { isLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { isDocumentNavigation } from '../security/document-navigation';
import { securityHeaders } from '../security/headers';
import { createNonce, requestNonce } from '../security/nonce';
import { settingsReturnSections, websiteSignInHref } from './return-target';

// The browser supplies the part of its own address that is absent from the document request.
const resumeSignIn = `{
  let section = ${JSON.stringify(settingsReturnSections)}.includes(location.hash) ? location.hash : '';
  if (location.hash.startsWith(${JSON.stringify('#' + pairingPrefix)}) && location.hash.length <= 161) {
    section = '#publishing';
    try {
      sessionStorage.setItem(${JSON.stringify(pairingStorageKey)}, JSON.stringify({
        hash: location.hash.slice(1), expires: Date.now() + 900000
      }));
    } catch {}
  }
  location.replace('/auth/sign-in?return_to=' + encodeURIComponent(location.pathname + location.search + section));
}`;

export function adaptSettingsSignInDocument(request: Request, response: Response): Response {
  if (response.status !== 302 || request.method !== 'GET' || !isDocumentNavigation(request)) return response;
  const url = new URL(request.url);
  const [, locale, segment, ...tail] = url.pathname.split('/');
  if (!isLocale(locale) || segment !== 'settings' || tail.length) return response;
  const href = websiteSignInHref(url.pathname + url.search);
  if (response.headers.get('location') !== href) return response;

  const nonce = requestNonce(request) ?? createNonce(request);
  const label = m.account_sign_in({}, { locale });
  const html = renderToStaticMarkup(
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{label}</title>
        <noscript>
          <meta httpEquiv="refresh" content={`0;url=${href}`} />
        </noscript>
      </head>
      <body>
        <main>
          <a href={href}>{label}</a>
        </main>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: resumeSignIn }} />
      </body>
    </html>,
  );
  const headers = securityHeaders(request, nonce, '');
  for (const value of response.headers.getSetCookie()) headers.append('set-cookie', value);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('content-language', locale);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-robots-tag', 'noindex, nofollow');
  headers.set('referrer-policy', 'no-referrer');
  return new Response(`<!doctype html>${html}`, { headers });
}

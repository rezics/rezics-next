import { pairingPrefix, pairingStorageKey } from '../accounts/publishing/pairing';
import { renderToStaticMarkup } from 'react-dom/server';
import { entryPaths, parseProductEntries, type ProductEntryConfig } from '../product-entry-config';
import { productRoute } from '../product-entry-navigation';
import { m } from '../paraglide/messages.js';
import { isDocumentNavigation } from '../security/document-navigation';
import { securityHeaders } from '../security/headers';
import { createNonce, requestNonce } from '../security/nonce';
import { ProductManifestLinks } from '../shell/product-manifest';
import { productForPath, type ProductId } from '../shell/product-navigation';
import { preferencesBootstrap } from '../shell/preferences-script';
import { ProductSignIn, signInProductName } from './product-sign-in';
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

export async function adaptSignInDocument(
  request: Request,
  response: Response,
  env: ProductEntryConfig,
  stylesheet = async () => (await import('../styles.css?url')).default,
): Promise<Response> {
  if (response.status !== 302 || request.method !== 'GET' || !isDocumentNavigation(request)) return response;
  const url = new URL(request.url);
  const { locale, path } = productRoute(url.pathname);
  if (!locale) return response;
  const href = websiteSignInHref(url.pathname + url.search);
  if (response.headers.get('location') !== href) return response;

  let product: ProductId | 'library' | undefined;
  if (path !== '/settings') {
    // Only the bare guarded start needs a signed-out choice. Direct work links keep their normal guard.
    if (url.search || !env.PRODUCT_ENTRIES || url.origin === env.PUBLIC_ORIGIN) return response;
    const entry = parseProductEntries(env)?.find((site) => site.mode === 'site' && site.origin === url.origin);
    if (!entry || !('product' in entry) || path !== entryPaths[entry.product]) return response;
    product = entry.product === 'library' ? 'library' : productForPath({ locale, pathname: url.pathname });
    if (!product) return response;
  }
  const nonce = requestNonce(request) ?? createNonce(request);
  const label = m.account_sign_in({}, { locale });
  const html = renderToStaticMarkup(
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{product ? `${signInProductName(product, locale)} · ${label}` : label}</title>
        {product ? (
          <>
            {product !== 'library' && <ProductManifestLinks product={product} locale={locale} />}
            <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
            <link rel="icon" href="/favicon.svg" />
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: preferencesBootstrap }} />
            <link rel="stylesheet" href={await stylesheet()} />
          </>
        ) : (
          <noscript>
            <meta httpEquiv="refresh" content={`0;url=${href}`} />
          </noscript>
        )}
      </head>
      <body>
        {product ? (
          <ProductSignIn product={product} locale={locale} main={env.PUBLIC_ORIGIN!} returnTo={url.pathname} />
        ) : (
          <>
            <main>
              <a href={href}>{label}</a>
            </main>
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: resumeSignIn }} />
          </>
        )}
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

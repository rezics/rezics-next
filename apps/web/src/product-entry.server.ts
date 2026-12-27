import * as v from 'valibot';
import type { kernelClient } from './kernel/client';
import { baseLocale, locales } from './paraglide/runtime.js';
import { routedIdPattern } from './paths/address';
import { limitRead, type ReadRateLimitEnv } from './rate-limit/read';
import { shellZonePath } from './shell/community-navigation';
import { validatePublicOrigin } from './shell/origin';
import { anonymousZoneFetch, readCurrentPublicZone } from './zones/public-zone-read';

const products = {
  notes: '/knowledge',
  studio: '/studio',
  conversations: '/studio/conversations',
  library: '/library',
  discussions: '/discussions',
  search: '/search',
  catalogue: '/discover',
  realms: '/realms/directory',
  zones: '/zones',
} as const;

const product = v.picklist(Object.keys(products) as (keyof typeof products)[]);
const zoneId = v.pipe(v.string(), v.length(36), v.regex(new RegExp('^' + routedIdPattern + '$')));
const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const entry = v.union([
  v.strictObject({ origin: v.string(), product }),
  v.strictObject({ origin: v.string(), zoneId }),
]);

export type ProductEntryEnv = ReadRateLimitEnv & {
  PRODUCT_ENTRIES?: string;
  PUBLIC_ORIGIN?: string;
  SITE_ORIGINS?: string;
  AUTH_ISSUER?: string;
  NATIVE_SIGN_IN_ORIGIN?: string;
  KERNEL_ORIGIN?: string;
};

function configuredEntry(env: ProductEntryEnv, origin: string) {
  const raw = env.PRODUCT_ENTRIES;
  if (!raw || raw.length > 8192) return;
  try {
    const website = validatePublicOrigin(env.PUBLIC_ORIGIN);
    if (origin === website || !website.startsWith('https://')) return;
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > 32) return;
    const reserved = new Set([website, ...(env.SITE_ORIGINS ?? '').split(',').map((site) => site.trim())]);
    for (const site of [env.AUTH_ISSUER, env.NATIVE_SIGN_IN_ORIGIN, env.KERNEL_ORIGIN]) {
      if (site) reserved.add(new URL(site).origin);
    }
    let selected: v.InferOutput<typeof entry> | undefined;
    for (const item of entries) {
      const candidate = v.parse(entry, item);
      const url = new URL(candidate.origin);
      if (
        url.protocol !== 'https:' ||
        url.origin !== candidate.origin ||
        url.hostname.length > 253 ||
        !dnsName.test(url.hostname) ||
        reserved.has(url.origin)
      )
        return;
      reserved.add(url.origin);
      if (url.origin === origin) selected = candidate;
    }
    if (selected) return { website, selected };
  } catch {
    // An invalid declaration disables the entire list, including earlier matches.
    return;
  }
}

const headers = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };

/** A dedicated address can only start a visit. The primary site owns language choice and sign-in. */
export async function productEntryResponse(
  request: Request,
  url: URL,
  env: ProductEntryEnv,
  client: typeof kernelClient,
): Promise<Response | undefined> {
  if (!env.PRODUCT_ENTRIES || (request.method !== 'GET' && request.method !== 'HEAD')) return;
  const locale = locales.find((language) => url.pathname === '/' + language || url.pathname === '/' + language + '/');
  if (!locale && url.pathname !== '/') return;
  const matched = configuredEntry(env, url.origin);
  if (!matched) return;
  const { website, selected } = matched;
  let path: string;
  if ('product' in selected) {
    path = products[selected.product];
  } else {
    // Page redirects precede ordinary document admission. Charge the anonymous read before disclosing an ID.
    const refused = await limitRead(request, env, 'ip:' + (request.headers.get('CF-Connecting-IP') ?? ''));
    if (refused) return refused;
    if (!env.KERNEL_ORIGIN) return new Response(null, { status: 503, headers });
    const zone = await readCurrentPublicZone(
      client(locale ?? baseLocale, undefined, anonymousZoneFetch),
      selected.zoneId,
      request.signal,
    );
    if (!zone?.navigation.some(({ route }) => route === '')) return new Response(null, { status: 404, headers });
    path = shellZonePath(zone.id);
  }
  // An explicit empty fragment prevents the browser from inheriting a private fragment from the alias.
  const location = website + (locale ? '/' + locale : '') + path + '#';
  return new Response(null, { status: 302, headers: { ...headers, location } });
}

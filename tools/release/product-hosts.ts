import { exactHttpsOrigin, parseProductEntries, type ProductEntry } from '../../apps/web/src/product-entry-config.ts';
import { hostedWebsiteEndpoints } from '../../services/auth/src/website-origins.ts';

type Route = Pick<ProductEntry, 'origin' | 'mode'>;

/** Private installed state. An empty routes list after withdrawal still requires origin isolation. */
export type Hosting = { routes?: Route[]; accountPages?: string[] };

const reserved = new Set(['api', 'auth', 'docs', 'staging', 'storybook', 'updates', 'vault', 'vault-api', 'www']);

/** DNS and certificates stay with the operator. Approving a host alone never routes it. */
export function approvedProductOrigins(domain: string, input: unknown): string[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 32 || new Set(input).size !== input.length)
    throw Error('Expected up to 32 distinct productOrigins');
  for (const origin of input) {
    const label = exactHttpsOrigin(origin) ? new URL(origin).hostname.split('.', 1)[0] : undefined;
    if (!label || reserved.has(label) || origin !== 'https://' + label + '.' + domain)
      throw Error('Expected dedicated HTTPS productOrigins directly under the profile domain');
  }
  return input;
}

/** Account supplies these registrations. The first entry is also the Account recovery destination. */
export function websiteOrigins(main: string, value: unknown): string[] {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string') throw Error('Invalid Website origins');
  const { origins } = hostedWebsiteEndpoints(value);
  if (!origins.includes(main)) throw Error('The Website registration must include Main');
  return [main, ...origins.filter((site) => site !== main)];
}

/** An Account rollback cannot remove callbacks from a live site or give one to a redirect. */
export function requireRegistration(routes: Route[] | undefined, registered: string[]) {
  if (routes?.some(({ mode, origin }) => registered.includes(origin) !== (mode === 'site')))
    throw Error('Match Website registrations to active product sites before changing Account or Main Web');
}

type WorkerConfig = {
  env: {
    ASSETS?: { type: string };
    NATIVE_SIGN_IN_ORIGIN?: { type: string; value?: string };
    PRODUCT_ENTRIES?: { type: 'text'; value: string };
  };
  assets?: { runWorkerFirst?: boolean; notFoundHandling?: string };
  triggers: { type: string; pattern?: string }[];
  domains?: unknown[];
};

export function bindProductHosts(
  config: WorkerConfig,
  values: Record<string, string>,
  compatible: boolean,
  approved: readonly string[],
  registered: unknown,
  installed: Hosting,
): Hosting {
  const raw = values.PRODUCT_ENTRIES;
  delete values.PRODUCT_ENTRIES;
  delete config.env.PRODUCT_ENTRIES;
  if (config.triggers.some((trigger) => trigger.type === 'fetch') || config.domains?.length)
    throw Error('Main Web routes must come from the release profile');
  if (!compatible) {
    if (raw !== undefined || installed.routes !== undefined)
      throw Error('This Main Web archive cannot isolate product hosts');
    return installed;
  }
  if (
    config.env.ASSETS?.type !== 'assets' ||
    config.assets?.runWorkerFirst !== true ||
    config.assets.notFoundHandling !== 'none'
  )
    throw Error('Main Web must check the origin before serving assets');
  if (raw === undefined && installed.routes === undefined) return installed;
  const native = config.env.NATIVE_SIGN_IN_ORIGIN;
  if ((raw !== undefined && typeof raw !== 'string') || (native && native.type !== 'text'))
    throw Error('Expected text product entries and native sign-in configuration');
  const main = values.PUBLIC_ORIGIN!;
  const sites = websiteOrigins(main, values.SITE_ORIGINS);
  const entries = parseProductEntries({
    ...(raw !== undefined ? { PRODUCT_ENTRIES: raw } : {}),
    PUBLIC_ORIGIN: main,
    SITE_ORIGINS: values.SITE_ORIGINS!,
    AUTH_ISSUER: values.AUTH_ISSUER!,
    KERNEL_ORIGIN: values.KERNEL_ORIGIN!,
    ...(native?.value ? { NATIVE_SIGN_IN_ORIGIN: native.value } : {}),
  });
  if (!entries || entries.some(({ origin }) => !approved.includes(origin) || origin === values.API_RESOURCE))
    throw Error('Expected valid PRODUCT_ENTRIES on independently approved productOrigins');

  const routes = entries.map(({ origin, mode }) => ({ origin, mode }));
  if (sites.length !== 1 + routes.filter(({ mode }) => mode === 'site').length)
    throw Error('Set SITE_ORIGINS to exactly Main and the selected product sites');
  requireRegistration(routes, sites);
  if (routes.length) {
    // PRODUCT_ENTRIES is a single Worker text binding, independent of the registered callback list.
    if (Buffer.byteLength(raw!) > 5_000) throw Error('Compact PRODUCT_ENTRIES to fit the 5 KB Worker variable limit');
    const origins = websiteOrigins(main, registered);
    if (!origins.length) throw Error('Refresh the Website registration projection from Account API');
    requireRegistration(routes, origins);
    requireRegistration(routes, installed.accountPages ?? []);
    config.env.PRODUCT_ENTRIES = { type: 'text', value: raw! };
    for (const { origin } of routes) config.triggers.push({ type: 'fetch', pattern: origin + '/*' });
  }
  return routes.length || installed.routes ? { ...installed, routes } : installed;
}

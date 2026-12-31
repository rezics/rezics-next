import { siteAction } from '../src/interactive/transport/site.ts';
import { exactHttpsOrigin } from '../src/product-entry-config.ts';

const origin = process.env.INTERACTIVE_RENDERER_ORIGIN;
const environment = process.env.INTERACTIVE_RENDERER_ENVIRONMENT;
if (!exactHttpsOrigin(origin)) throw new Error('Expected an exact HTTPS INTERACTIVE_RENDERER_ORIGIN');
if (environment !== 'production' && environment !== 'staging')
  throw new Error('Select production or staging with INTERACTIVE_RENDERER_ENVIRONMENT');

const sites = process.env.SITE_ORIGINS;
if (!sites || !siteAction(sites.split(',')[0]!.trim(), { SITE_ORIGINS: sites, INTERACTIVE_RENDERER_ORIGIN: origin }))
  throw new Error('Expected registered SITE_ORIGINS on separate sites from the renderer');

const staging = environment === 'staging';
const suffix = staging ? '-staging' : '';

export default {
  worker: {
    name: 'rezics-interactive-renderer' + suffix,
    entrypoint: '../src/interactive/transport/renderer.ts',
    compatibilityDate: '2026-10-25',
    workersDev: false,
    previewUrls: false,
    domains: [new URL(origin).hostname],
    env: {
      SITE_ORIGINS: { type: 'text', value: sites },
      DELIVERY: { type: 'worker', worker: 'rezics-web' + suffix, exportName: 'InteractivePostDelivery' },
      INTERACTIVE_RENDERER_ORIGIN: { type: 'text', value: origin },
      LAUNCHES_10S: { type: 'rate-limit', namespace: staging ? '2033' : '1033', simple: { limit: 100, period: 10 } },
    },
  },
};

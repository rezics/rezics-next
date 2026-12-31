import { developmentSites } from '../../scripts/development-sites.ts';

const handbook = new URL(developmentSites.handbook).hostname;

export default {
  worker: {
    name: 'rezics-docs',
    compatibilityDate: '2026-12-26',
    domains: [handbook],
    triggers: [{ type: 'fetch', pattern: handbook + '/*', zone: new URL(developmentSites.home).hostname }],
    workersDev: false,
    previewUrls: false,
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: '404-page' },
  },
};

import { developmentSites } from '../../scripts/development-sites.ts';

export default {
  worker: {
    name: 'rezics-docs',
    compatibilityDate: '2026-12-26',
    domains: [new URL(developmentSites.handbook).hostname, 'handbook.rezics.com'],
    workersDev: false,
    previewUrls: false,
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: '404-page' },
  },
};

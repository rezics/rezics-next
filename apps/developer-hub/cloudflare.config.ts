import { developmentSites } from '../../scripts/development-sites.ts';

export default {
  worker: {
    name: 'rezics-developer-hub',
    compatibilityDate: '2026-12-31',
    domains: [new URL(developmentSites.home).hostname],
    workersDev: false,
    previewUrls: false,
    assets: { notFoundHandling: '404-page' },
  },
};

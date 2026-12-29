export default {
  worker: {
    name: 'rezics-docs',
    compatibilityDate: '2026-12-26',
    domains: ['handbook.rezics.com'],
    triggers: [{ type: 'fetch', pattern: 'handbook.rezics.com/*', zone: 'rezics.com' }],
    workersDev: false,
    previewUrls: false,
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: '404-page' },
  },
};

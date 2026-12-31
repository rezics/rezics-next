// Retire only the docs binding when the public documentation site takes over.
export default {
  worker: {
    name: 'rezics-handbook-redirect',
    compatibilityDate: '2026-12-26',
    domains: ['docs.rezics.com'],
    triggers: [{ type: 'fetch', pattern: 'handbook.rezics.com/*', zone: 'rezics.com' }],
    workersDev: false,
    previewUrls: false,
  },
};

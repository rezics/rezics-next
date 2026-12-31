export default {
  worker: {
    name: 'rezics-storybook-redirect',
    compatibilityDate: '2026-12-26',
    triggers: [{ type: 'fetch', pattern: 'storybook.rezics.com/*', zone: 'rezics.com' }],
    workersDev: false,
    previewUrls: false,
  },
};

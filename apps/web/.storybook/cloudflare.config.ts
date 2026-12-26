export default {
  worker: {
    name: 'rezics-storybook',
    compatibilityDate: '2026-10-29',
    domains: ['storybook.rezics.com'],
    workersDev: true,
    previewUrls: false,
    env: { COLLECTION_FILTERS: { type: 'text', value: 'true' } },
  },
};

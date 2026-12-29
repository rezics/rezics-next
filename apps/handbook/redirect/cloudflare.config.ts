// Retire this temporary domain binding when the public documentation site takes over.
export default {
  worker: {
    name: 'rezics-handbook-redirect',
    compatibilityDate: '2026-12-26',
    domains: ['docs.rezics.com'],
    workersDev: false,
    previewUrls: false,
  },
};

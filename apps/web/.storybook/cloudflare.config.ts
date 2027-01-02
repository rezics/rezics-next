import { developmentSites } from '../../../scripts/development-sites.ts';

export default {
  worker: {
    name: 'rezics-storybook',
    compatibilityDate: '2026-10-29',
    domains: [new URL(developmentSites.storybook).hostname],
    workersDev: false,
    previewUrls: false,
    env: { COLLECTION_FILTERS: { type: 'text', value: 'true' } },
  },
};

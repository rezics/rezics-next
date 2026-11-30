import type { StorybookConfig } from '@storybook/react-vite';
import { fileURLToPath } from 'node:url';
import web from '../../.storybook/main.ts';

const directory = fileURLToPath(new URL('../../.storybook/', import.meta.url));
const config: StorybookConfig = {
  ...web,
  stories: ['../../src/stories/10-feed-card-reading.stories.tsx', '../../src/stories/board-feed-media.stories.tsx'],
  staticDirs: (Array.isArray(web.staticDirs) ? web.staticDirs : []).map((entry) =>
    typeof entry === 'string' ? `${directory}${entry}` : { ...entry, from: `${directory}${entry.from}` },
  ),
  addons: [],
  refs: {},
  features: { ...web.features, componentsManifest: false },
  typescript: { reactDocgen: false },
  async viteFinal(base, options) {
    const configured = await web.viteFinal!(base, options);
    // The focused test build needs neither the documentation manifest nor its producer.
    configured.plugins = (configured.plugins ?? []).filter(
      (plugin) =>
        !(plugin && typeof plugin === 'object' && 'name' in plugin && plugin.name === 'rezics:storybook-static-docgen'),
    );
    return configured;
  },
};
export default config;

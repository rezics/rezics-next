import { addons } from 'storybook/manager-api';
import './composed-globals';
import './related-guides';

// Keep all Web areas in reach before a reviewer chooses a branch.
addons.setConfig({
  // Start with the full canvas on desktop. Phones already have an addon drawer.
  layout: {
    showPanel: !window.matchMedia('(min-width: 600px)').matches,
    ...(window.matchMedia('(min-width: 1280px)').matches && { navSize: 384 }),
  },
  sidebar: {
    collapsedRoots: [
      'zones',
      'book',
      'library',
      'studio',
      'feeds',
      'lists',
      'discover',
      'realms',
      'subjects',
      'community',
      'commerce',
      'account',
      'catalogue',
      'content',
      'moderation',
      'staff',
      'site-shell',
      'geography',
    ],
  },
});

declare const CONFIG_TYPE: 'DEVELOPMENT' | 'PRODUCTION';

if (CONFIG_TYPE === 'DEVELOPMENT') {
  // Storybook probes each child only at server startup. A late child stays "unknown", so the manager
  // sends credentials to its public wildcard-CORS index. Use the public fetch mode for local catalogues.
  const { REFS } = window as Window & { REFS?: Record<string, { url: string; type: string }> };
  for (const ref of Object.values(REFS ?? {})) {
    if (ref.type !== 'unknown') continue;
    const url = new URL(ref.url, window.location.href);
    if (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && !url.username && !url.password) {
      ref.type = 'server-checked';
    }
  }
}

if (CONFIG_TYPE === 'PRODUCTION') {
  void fetch('./build.json')
    .then((response) => {
      if (!response.ok) throw new Error(`Could not load build metadata: ${response.status}`);
      return response.json() as Promise<{ commit: string; builtAt: string }>;
    })
    .then(({ commit, builtAt }) => {
      const title = `REZICS Storybook · ${commit.slice(0, 7)} · ${builtAt}`;
      const updateTitle = () => {
        if (document.title !== title) document.title = title;
      };
      updateTitle();
      new MutationObserver(updateTitle).observe(document.querySelector('title')!, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    })
    .catch((error: unknown) => console.warn('Storybook build metadata is unavailable.', error));
}

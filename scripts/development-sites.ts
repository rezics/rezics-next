/** Canonical origins for links published by REZICS development tools and their callers. */
export const developmentSites = {
  home: 'https://rezics.dev',
  handbook: 'https://handbook.rezics.dev',
  storybook: 'https://storybook.rezics.dev',
  storybookMedia: 'https://storybook-media.rezics.dev',
} as const;

/** Each public site owns its search results. The client supplies the origin. */
export type DevelopmentEntry = {
  title: string;
  section: string;
  path: string;
  terms?: string;
};

export function managerId(catalogue: string, story: string) {
  return catalogue === 'web' ? story : catalogue + '_' + story;
}

export function storyId(word: string) {
  if (!word.includes('/')) return word;
  try {
    const url = new URL(word, developmentSites.storybook);
    const path = url.searchParams.get('path') ?? url.pathname;
    const id = path.match(/^\/(?:story|docs)\/([\w-]+)$/)?.[1] ?? url.searchParams.get('id');
    if (!id) return word;
    const child = url.pathname.match(/^\/([\w-]+)\/(?:iframe|iframe\.html|index\.html)?$/)?.[1];
    return child ? managerId(child, id) : id;
  } catch {
    return word;
  }
}

// Stable paths on the configured Website. Installation, routing and grants stay with each host.
export const productPaths = {
  notes: '/knowledge',
  studio: '/studio',
  dialogue: '/studio/conversations',
  research: '/knowledge/research',
  compare: '/catalogue/compare',
  cite: '/cite',
  lists: '/collections',
  rank: '/rank',
  worlds: '/atlases',
} as const;

export const entryPaths = {
  ...productPaths,
  library: '/library',
  discussions: '/discussions',
  search: '/search',
  catalogue: '/discover',
  openings: '/openings',
  realms: '/realms/directory',
  zones: '/zones',
  pages: '/my/pages',
} as const;

// Existing Desktop keys also appear in startup preferences and installed shortcuts.
export const desktopPaths = {
  products: '/products',
  knowledge: productPaths.notes,
  studio: productPaths.studio,
  conversations: productPaths.dialogue,
  research: productPaths.research,
  compare: productPaths.compare,
  cite: productPaths.cite,
  lists: productPaths.lists,
  rank: productPaths.rank,
  worlds: productPaths.worlds,
} as const;

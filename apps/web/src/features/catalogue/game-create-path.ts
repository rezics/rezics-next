/** These entry points select a draft in the same editor. Only native reads can supply a genre target. */
export type GameCreation = 'game' | 'visual-novel' | 'release';

export function gameCreatePath(creation: GameCreation = 'game'): string {
  if (creation === 'visual-novel') return '/catalogue/game?genre=visual-novel';
  if (creation === 'release') return '/catalogue/game?' + new URLSearchParams({ type: 'wd:Q20631656' });
  return '/catalogue/game';
}

export function gameCreateSearch(search: Record<string, unknown>) {
  const type = search.type === 'wd:Q20631656' ? search.type : undefined;
  return {
    type,
    genre: !type && search.genre === 'visual-novel' ? search.genre : undefined,
  };
}

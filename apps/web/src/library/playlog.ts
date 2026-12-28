import type { Release } from '../subject/definitions';
import { libraryProfile } from './released-profile';

export const gameWork = 'schema:VideoGame';
export const gameRelease = 'wd:Q20631656';

export function gameShelfType(type?: string) {
  return type === gameWork || type === gameRelease ? type : undefined;
}

/** Only the installed game's own profiles can offer a switch or profile history. */
export function gameShelfScope(release: Release, type?: string) {
  const selected = gameShelfType(type);
  if (!selected) return;
  const alternate = selected === gameWork ? gameRelease : gameWork;
  const profile = (id: string) => (id === gameWork ? 'game.playing' : 'game.release');
  const profileId = profile(selected);
  if (libraryProfile(release, selected)?.id !== profileId) return;
  return { profileId, ...(libraryProfile(release, alternate)?.id === profile(alternate) && { alternate }) };
}

/** Exact Subject types shared by profile editors, reading surfaces and Library labels. */
export const gameTypes = ['schema:VideoGame', 'wd:Q689445', 'wd:Q209163', 'wd:Q20631656'] as const;
export const storyArcType = 'wd:Q2620972';
export const albumType = 'schema:MusicAlbum';
export const recordingType = 'schema:MusicRecording';
export const musicReleaseType = 'schema:MusicRelease';

const screenTypes = ['schema:Movie', 'schema:TVSeries', 'schema:TVSeason', 'schema:Episode'] as const;

export function isScreenType(type: string): boolean {
  return screenTypes.some((id) => id === type);
}

export function musicReleaseEntry(type: string, types?: readonly string[]) {
  return type === musicReleaseType || !!types?.includes(musicReleaseType);
}

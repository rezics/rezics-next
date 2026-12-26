export type EpisodeProgressView = { revision: number; episodes: EpisodeCompletion[]; next: string | null; };
export type EpisodeCompletion = { episodeSubjectId: string | null; completed: boolean | null; membership: 'member' | 'detached' | 'unavailable'; ordinal: string | null; };

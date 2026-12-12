export const gameAtlasLinkLimit = 32_768;

export type GameAtlasLink = {
  href: string;
  revision: number;
  sheet?: string;
  at?: number;
  branch?: string;
  marker?: string;
  layers?: string[];
};

// An unreadable selection can still be replaced or forgotten without exposing its contents.
export type GameAtlas = { version: string | null; link: GameAtlasLink | null };

export interface GameAtlasApi {
  readGameAtlas(instanceId: string): Promise<GameAtlas>;
  setGameAtlas(instanceId: string, expectedVersion: string | null, href: string | null): Promise<GameAtlas>;
  openGameAtlas(instanceId: string, version: string): Promise<void>;
  discoverGameAtlases(instanceId: string, expectedSubjectId: string | null): Promise<void>;
}

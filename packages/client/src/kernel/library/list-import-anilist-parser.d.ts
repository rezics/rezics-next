export declare const parseAniList: (upload: string, scoreFormat?: string) => { document: JsonObject[] | JsonObject; scoreFormat: string | null; rows: AniListRow[]; };
export type AniListRow = { evidence: JsonObject; group: JsonObject | null; identifiers: { source: 'anilist' | 'myanimelist'; externalId: string; }[]; fields: { field: string; validity: 'valid' | 'unknown' | 'invalid'; reason: string; }[]; scoreLexeme?: string; };
export type JsonObject = { [x: string]: unknown; };

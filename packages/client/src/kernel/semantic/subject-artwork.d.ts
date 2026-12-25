import type { Release } from '@rezics/definitions';
import type { CoverSummary } from './contract/summaries.ts';
import type { Statement } from './item.ts';
export declare const artworkRoles: readonly ['avatar', 'cover', 'icon', 'logo', 'banner', 'background', 'gallery'];
type Role = (typeof artworkRoles)[number];
export type SubjectArtwork = {
    role: Role;
    cover: CoverSummary;
    zoom?: number;
};
export type SubjectPreviewDetails = {
    typeLabel: string;
    artwork: SubjectArtwork[];
};
/** An editor addresses an existing statement. A proposal contains only the proposed value. */
export type ArtworkTarget = {
    statement: string;
} | {
    media: string;
};
export type ArtworkChoice = {
    property: string;
    id: string;
    statement: Pick<Statement, 'rank' | 'value'> & {
        qualifiers?: {
            property: string;
            value: Statement['value'];
        }[];
    };
};
export declare function isArtworkProperty(property: unknown): boolean;
export declare const previewSubjectsLimit = 32;
export declare const artworkLimit = 7;
/** A tagged avatar or banner cannot accidentally replace the catalogue cover. */
export declare function coverChoice(choices: readonly ArtworkChoice[]): ArtworkChoice | undefined;
/** Only Global selections enter this function. A separate source and media check still applies. */
export declare function artworkChoices(release: Pick<Release, 'types' | 'properties'>, type: string, choices: readonly ArtworkChoice[], target?: ArtworkTarget): {
    id: string;
    property: string;
    role: "avatar" | "background" | "banner" | "cover" | "gallery" | "icon" | "logo";
    media: string;
    x: number | undefined;
    y: number | undefined;
    zoom: number | undefined;
    preferred: boolean;
}[];
export {};

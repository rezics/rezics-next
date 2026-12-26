import { type CompositionDocument } from '@rezics/composition';
import type { Pool } from 'pg';
import { type AuthoritativeTime } from '../command/command.ts';
import type { ZoneOwned, ZonePageRequest } from './contract.ts';
import { type ZonePageTarget } from './resource-projection.ts';
import { type ZoneHead } from './resource-store.ts';
import { type ZoneAccessHandle, type ZoneAccountActor, type ZoneActor, type ZoneQueryClient, type ZoneResourceAccessPort, type ZoneResourceRuntimeDependencies } from './resource-access-port.ts';
export { zonePublic } from './resource-projection.ts';
export declare function requireZoneAccount(actor: ZoneActor): asserts actor is ZoneAccountActor;
export declare function zoneIdentity(id: string): {
    route: number;
    id: string;
};
export declare function zoneOwned(row: ZoneHead): ZoneOwned;
export type ZoneCollectionBasis = {
    mounts: string[];
    revision: string;
    lifecycleRevision: string;
    visibility: ZoneHead['visibility'];
    ownerId: string | null;
};
export declare function zoneReadTransaction<T>(pool: Pool, work: (client: ZoneQueryClient) => Promise<T>, deadline?: number, ports?: ZoneResourceAccessPort): Promise<T>;
export type ZoneReadDependencies = ZoneResourceRuntimeDependencies & {
    ports?: ZoneResourceAccessPort;
};
/** Current metadata, configuration, owner listing and authorized page descriptors. Access is the bound port. */
export declare function createZoneReads(dependencies: ZoneReadDependencies): {
    resolvePage: (actor: ZoneActor, zoneId: string, target: ZonePageTarget, deadline: number) => Promise<{
        id: string;
        route: string;
        title: string | null;
    } | null>;
    metadata: (actor: ZoneActor, id: string, deadline: number) => Promise<{
        zone: {
            id: string;
            revision: string;
            labels: {
                de?: string;
                en?: string;
                es?: string;
                fr?: string;
                ja?: string;
                ko?: string;
                "zh-Hans"?: string;
                "zh-Hant"?: string;
            };
            primaryLanguage?: "de" | "en" | "es" | "fr" | "ja" | "ko" | "zh-Hans" | "zh-Hant" | null;
            visibility: "private" | "public" | "unlisted";
            appearance: {
                density?: "comfortable" | "compact";
                radius?: "lg" | "md" | "sm";
                surface?: "cards" | "flat";
                cover?: "landscape" | "portrait" | "square";
                headingScale?: "lg" | "md";
            };
            headerMode?: "auto-hide" | "replace";
            avatar?: {
                id: string;
                format: "avif" | "webp";
                width: number;
                height: number;
            };
            headerArtwork?: {
                id: string;
                format: "avif" | "webp";
                width: number;
                height: number;
            };
            navigation: {
                route: string;
            }[];
        };
    }>;
    configuration: (actor: ZoneActor, id: string, deadline: number) => Promise<{
        zone: {
            id: string;
            revision: string;
            labels: {
                de?: string;
                en?: string;
                es?: string;
                fr?: string;
                ja?: string;
                ko?: string;
                "zh-Hans"?: string;
                "zh-Hant"?: string;
            };
            primaryLanguage?: "de" | "en" | "es" | "fr" | "ja" | "ko" | "zh-Hans" | "zh-Hant" | null;
            visibility: "private" | "public" | "unlisted";
            appearance: {
                density?: "comfortable" | "compact";
                radius?: "lg" | "md" | "sm";
                surface?: "cards" | "flat";
                cover?: "landscape" | "portrait" | "square";
                headingScale?: "lg" | "md";
            };
            headerMode?: "auto-hide" | "replace";
            avatar?: {
                id: string;
                format: "avif" | "webp";
                width: number;
                height: number;
            };
            headerArtwork?: {
                id: string;
                format: "avif" | "webp";
                width: number;
                height: number;
            };
            navigation: {
                route: string;
            }[];
            ownerId: string;
            deletedAt: string | null;
            restoreUntil: string | null;
        };
        configuration: import("@rezics/composition").ZoneConfiguration;
        mounts: string[];
    }>;
    collectionBasis(actor: ZoneActor, id: string, deadline: number): Promise<ZoneCollectionBasis>;
    list: (actor: ZoneActor, query: {
        limit?: number;
        cursor?: string;
        deleted?: boolean;
    }, deadline: number) => Promise<{
        zones: {
            id: string;
            revision: string;
            labels: {
                de?: string;
                en?: string;
                es?: string;
                fr?: string;
                ja?: string;
                ko?: string;
                "zh-Hans"?: string;
                "zh-Hant"?: string;
            };
            primaryLanguage?: "de" | "en" | "es" | "fr" | "ja" | "ko" | "zh-Hans" | "zh-Hant" | null;
            visibility: "private" | "public" | "unlisted";
            appearance: {
                density?: "comfortable" | "compact";
                radius?: "lg" | "md" | "sm";
                surface?: "cards" | "flat";
                cover?: "landscape" | "portrait" | "square";
                headingScale?: "lg" | "md";
            };
            headerMode?: "auto-hide" | "replace";
            avatar?: {
                id: string;
                format: "avif" | "webp";
                width: number;
                height: number;
            };
            headerArtwork?: {
                id: string;
                format: "avif" | "webp";
                width: number;
                height: number;
            };
            navigation: {
                route: string;
            }[];
            ownerId: string;
            deletedAt: string | null;
            restoreUntil: string | null;
        }[];
        next: string | null;
    }>;
    page: (actor: ZoneActor, id: string, route: string | null, deadline: number, expectedRevision?: string, selection?: ZonePageRequest['selection']) => Promise<{
        zone: {
            id: string;
            revision: string;
            labels: {
                de?: string;
                en?: string;
                es?: string;
                fr?: string;
                ja?: string;
                ko?: string;
                "zh-Hans"?: string;
                "zh-Hant"?: string;
            };
            primaryLanguage?: "de" | "en" | "es" | "fr" | "ja" | "ko" | "zh-Hans" | "zh-Hant" | null;
            visibility: "private" | "public" | "unlisted";
            appearance: {
                density?: "comfortable" | "compact";
                radius?: "lg" | "md" | "sm";
                surface?: "cards" | "flat";
                cover?: "landscape" | "portrait" | "square";
                headingScale?: "lg" | "md";
            };
            headerMode?: "auto-hide" | "replace";
            avatar?: import("@rezics/composition").ZoneImage;
            headerArtwork?: import("@rezics/composition").ZoneImage;
            navigation: {
                route: string;
            }[];
        };
        document: CompositionDocument | null;
        route: string | null;
        bookContinuation: {
            section: string;
            node: string;
            route: string;
        } | undefined;
        sources: {
            scopes: string[];
            mounts: string[];
            releaseDigest: string;
            revision: string;
        };
        time: AuthoritativeTime;
        component: {
            partition: number;
            epoch: number;
            position: bigint;
        };
    }>;
    canName: (actor: ZoneActor, id: string, deadline: number) => Promise<boolean>;
};
export type { ZoneAccessHandle, ZoneAccountActor, ZoneActor, ZoneQueryClient };

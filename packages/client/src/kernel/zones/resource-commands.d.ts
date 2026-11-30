import { type CommandOutcome } from '../command/command.ts';
import type { ZoneConfigureInput, ZoneCreateInput, ZoneDuplicateInput, ZoneHoldInput, ZonePublishInput, ZonePurgeInput, ZoneTakedownInput } from './contract.ts';
import { type ZoneAccessHandle, type ZoneAccountActor, type ZoneActor, type ZoneResourceAccessPort, type ZoneResourceRuntimeDependencies } from './resource-access-port.ts';
export type ZoneMutation = 'configure' | 'publish' | 'delete' | 'restore' | 'takedown' | 'release_takedown';
export type ZonePlatformMutation = 'hold' | 'release_hold' | 'purge';
export declare function zoneIfMatch(value: string | undefined): string;
export type ZoneCommandDependencies = ZoneResourceRuntimeDependencies & {
    ports?: ZoneResourceAccessPort;
};
/** Native create, configure, publish, delete, restore, takedown and platform lifecycle. Access is the bound port. */
export declare function createZoneCommands(dependencies: ZoneCommandDependencies): {
    create: (actor: ZoneActor, input: ZoneCreateInput, key: string, deadline: number) => Promise<CommandOutcome<{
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
    }>>;
    duplicate: (actor: ZoneActor, id: string, input: ZoneDuplicateInput, expected: string, key: string, deadline: number) => Promise<CommandOutcome<{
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
    }>>;
    mutate: (actor: ZoneActor, id: string, operation: ZoneMutation, input: ZoneConfigureInput | ZonePublishInput | ZoneTakedownInput | null, expected: string, key: string, deadline: number) => Promise<CommandOutcome<{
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
            ownerId: string;
            deletedAt: string | null;
            restoreUntil: string | null;
        };
    }>>;
    platform: {
        (actor: ZoneActor, id: string, operation: 'hold' | 'release_hold', input: ZoneHoldInput | Record<string, never>, key: string, deadline: number): Promise<CommandOutcome<{
            id: string;
            held: boolean;
        }>>;
        (actor: ZoneActor, id: string, operation: 'purge', input: ZonePurgeInput, key: string, deadline: number): Promise<CommandOutcome<{
            id: string;
            state: 'purge_pending';
        }>>;
    };
};
export type { ZoneAccessHandle, ZoneAccountActor, ZoneActor };

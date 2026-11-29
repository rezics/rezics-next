import type { ZoneConfiguration, ZoneImage, ZoneImagePurpose } from '@rezics/composition';
import type { Pool } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
import type { Access, AccessCheck, AccessClient, Actor } from '../request/access.ts';
export declare const zoneImageSlots: readonly [{
    readonly field: 'avatarMediaId';
    readonly slot: 'avatar';
    readonly purpose: 'zone-avatar';
    readonly width: 128;
}, {
    readonly field: 'headerArtworkMediaId';
    readonly slot: 'headerArtwork';
    readonly purpose: 'zone-header-artwork';
    readonly width: 640;
}];
type Field = (typeof zoneImageSlots)[number]['field'];
type ConfiguredImages = Pick<ZoneConfiguration, Field>;
type PresentedImages = Partial<Record<(typeof zoneImageSlots)[number]['slot'], ZoneImage>>;
export type ZoneImageAccess = {
    writable(client: AccessClient, resource: {
        route: number;
        id: string;
    }): Promise<boolean>;
    prepareRead(context: {
        pool: Pool;
        access: Access;
        deadline: number;
    }, actor: Actor, zone: {
        route: number;
        id: string;
    }, mediaId: string, purpose: ZoneImagePurpose): Promise<AccessCheck>;
};
export declare function claimZonePresentationMedia(tx: CommandTransaction, zone: {
    route: number;
    id: string;
}, current: ConfiguredImages, next: ConfiguredImages): Promise<void>;
export declare function readZonePresentationMedia(client: AccessClient, zone: {
    route: number;
    id: string;
}, configuration: ConfiguredImages): Promise<PresentedImages>;
export {};

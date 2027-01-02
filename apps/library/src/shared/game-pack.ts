import { gamePackFolders, type Instance, type PackGame } from '@rezics/launcher-contract';
import type { reviewShopGamePack } from '@rezics/launcher-core';

export type { PackGame };
export const packGames = {
  factorio: { name: 'Factorio', version: '2.0.16', folder: gamePackFolders.factorio },
  mindustry: { name: 'Mindustry', version: '160.3', folder: gamePackFolders.mindustry },
  terraria: { name: 'Terraria', version: '1.4.4.9', folder: gamePackFolders.terraria },
} satisfies Record<PackGame, { name: string; version: string; folder: string }>;

export function supportsPackReview(instance: Instance) {
  return (
    instance.kind === 'local' &&
    !instance.openSource &&
    !instance.modProfile &&
    !instance.removed &&
    !instance.storageCleanup
  );
}

type Review = Awaited<ReturnType<typeof reviewShopGamePack>>;
export type PackComparison = Pick<
  Review['receipt'],
  'id' | 'targetId' | 'version' | 'title' | 'license' | 'requires'
> & {
  ticket: string;
  source: Review['receipt']['source']['kind'];
  endsAt?: string;
  pack: Pick<Review['preview'], 'title' | 'version' | 'name' | 'game' | 'gameVersion' | 'sha256' | 'size' | 'payload'>;
};

export interface GamePackApi {
  chooseGamePack(instanceId: string, game: PackGame, version: string): Promise<PackComparison | null>;
  finishGamePack(ticket: string, confirm: boolean): Promise<boolean>;
}

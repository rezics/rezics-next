import type { PrivateFileList, PrivateFileSnapshot } from '@rezics/client';
import type { Instance, MinecraftWorld, Snapshot } from '@rezics/launcher-contract';

export function privateSaveKind(game: Instance): PrivateFileSnapshot['kind'] | undefined {
  if (game.kind === 'minecraft') return 'minecraft-world';
  if (game.kind === 'visual-novel') return 'vn-save';
  if (game.kind === 'local' && (!game.openSource || game.openSource.saves?.portable)) return 'local-save';
}

export const saveKindNames = {
  'vn-save': 'Visual novel',
  'minecraft-world': 'Minecraft world',
  'local-save': 'Local game',
} satisfies Record<PrivateFileSnapshot['kind'], string>;

export type StoredSave = PrivateFileSnapshot & {
  worldName?: string;
  diverged: boolean;
  incompatible?: boolean;
  commonGeneration?: number;
};
export type SaveUsage = Omit<PrivateFileList, 'snapshots'>;
export function trashProjection(usage: SaveUsage, bytes: number) {
  return {
    slots: usage.usedFiles + usage.reservedFiles,
    trashFiles: usage.trashFiles + 1,
    trashBytes: usage.trashBytes + bytes,
  };
}

export type SaveInventory = SaveUsage & {
  profileId: string;
  folder?: string;
  excluded?: number;
  local: Snapshot[];
  worlds: MinecraftWorld[];
  remote: StoredSave[];
};
export type SaveAction = 'upload' | 'download' | 'delete';
export type SaveReview = { ticket: string; profileId: string; folder?: string } & (
  | {
      action: 'upload';
      local: Snapshot;
      files?: { name: string; bytes: number }[];
      roots: { id: string; files: number; bytes: number }[];
      bytes: number;
      sha256: string;
      parents: StoredSave[];
      matching?: StoredSave;
    }
  | { action: 'download'; remote: StoredSave }
  | { action: 'delete'; remote: StoredSave; after: ReturnType<typeof trashProjection> }
);

export interface CloudApi {
  listCloudSaves(instanceId: string): Promise<SaveInventory>;
  previewCloudSave(instanceId: string, profileId: string, action: SaveAction, id: string): Promise<SaveReview>;
  applyCloudSave(ticket: string, parentId: string | null, confirmedFolder?: boolean): Promise<Snapshot | null>;
}

export const cloudCommands = ['listCloudSaves', 'previewCloudSave', 'applyCloudSave'] as const;

import type { PrivateFileSnapshot } from '@rezics/client';
import type { MinecraftWorld, Snapshot } from '@rezics/launcher-contract';

export type StoredSave = PrivateFileSnapshot & { worldName?: string; diverged: boolean };
export type SaveInventory = {
  profileId: string;
  usedBytes: number;
  quotaBytes: number;
  local: Snapshot[];
  worlds: MinecraftWorld[];
  remote: StoredSave[];
};
export type SaveAction = 'upload' | 'download' | 'delete';
export type SaveReview = { ticket: string; profileId: string } & (
  | {
      action: 'upload';
      local: Snapshot;
      roots: { id: string; files: number; bytes: number }[];
      bytes: number;
      sha256: string;
      parents: StoredSave[];
      matching?: StoredSave;
    }
  | { action: 'download' | 'delete'; remote: StoredSave }
);

export interface CloudApi {
  listCloudSaves(instanceId: string): Promise<SaveInventory>;
  previewCloudSave(instanceId: string, profileId: string, action: SaveAction, id: string): Promise<SaveReview>;
  applyCloudSave(ticket: string, parentId: string | null): Promise<Snapshot | null>;
}

export const cloudCommands = ['listCloudSaves', 'previewCloudSave', 'applyCloudSave'] as const;

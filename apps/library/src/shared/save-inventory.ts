import type { PrivateFileList } from '@rezics/client';

export interface AccountStorage {
  inspectAccountStorage(): Promise<PrivateFileList & { review: string }>;
  removeAccountSave(review: string, snapshotId: string): Promise<void>;
}

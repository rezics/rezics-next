import { invoke } from '@tauri-apps/api/core';
import type { LocalFile, LocalFilePort, OpenedManuscript, SaveManuscript } from './local-session.ts';

export const tauriFiles: LocalFilePort = {
  open: () => invoke<OpenedManuscript | null>('open_manuscript'),
  release: (handle) => invoke<void>('release_manuscript', { handle }),
  save: (handle, source) => invoke<SaveManuscript>('save_manuscript', { handle, source }),
  saveAs: (suggestedName, source) => invoke<LocalFile | null>('save_manuscript_as', { suggestedName, source }),
  writeProof: (suggestedName, source) => invoke<string | null>('write_proof', { suggestedName, source }),
};

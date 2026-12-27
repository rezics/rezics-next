import { invoke } from '@tauri-apps/api/core';
import type { LocalFile, EditorFilePort, OpenedManuscript, SaveManuscript } from './local-session.ts';

export const tauriFiles: EditorFilePort = {
  open: () => invoke<OpenedManuscript | null>('open_manuscript'),
  release: (handle) => invoke<void>('release_manuscript', { handle }),
  check: (handle) => invoke('save_manuscript', { handle, source: null }),
  save: (handle, source) => invoke<SaveManuscript>('save_manuscript', { handle, source }),
  saveAs: (suggestedName, source) => invoke<LocalFile | null>('save_manuscript_as', { suggestedName, source }),
  writeProof: (suggestedName, source) => invoke<string | null>('write_proof', { suggestedName, source }),
};

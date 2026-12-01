import { invoke } from '@tauri-apps/api/core';
import type { LocalFile, LocalFilePort, OpenedManuscript, SaveManuscript } from './local-session.ts';

export const tauriFiles: LocalFilePort = {
  open: () => invoke<OpenedManuscript | null>('open_manuscript'),
  save: (handle, source) => invoke<SaveManuscript>('save_manuscript', { handle, source }),
  saveAs: (suggestedName, source) => invoke<LocalFile | null>('save_manuscript_as', { suggestedName, source }),
};

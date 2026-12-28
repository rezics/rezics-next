import { sendToFic } from '../studio';
import { createContext, useContext } from 'react';
import type { ClipTemplate } from '@rezics/web-clipper';
import { listSelections, saveSelection, reopenSelection, forgetSelection } from './kept-highlights';
import { transferLibrary } from './backup-store';
import { locate, pickField, readFicTab, readPage } from './browser';
import { choices, listDiscussions, search } from './lookup';
import { copyAnnotation, getClip, listClips, scanClips, updateClip, readSelection, listSets, writeSet } from './saved';

const browser = {
  sendToFic,
  readFicTab,
  readPage,
  readerSize: () => localStorage.getItem('connect.reader.size'),
  saveReaderSize: (size: string) => localStorage.setItem('connect.reader.size', size),
  locate,
  pickField,
  copyAnnotation,
  getClip,
  listClips,
  scanClips,
  readSelection,
  listSelections,
  saveSelection,
  reopenSelection,
  forgetSelection,
  listSets,
  writeSet,
  updateClip,
  search,
  choices,
  listDiscussions,
  transferLibrary,
  selectBackup: (file?: File) => file,
  selectPassage: (file?: File) => file,
  selectTemplate: (file?: File) => file,
  listTemplates: (): Promise<Record<string, unknown>> => chrome.storage.local.get(null),
  saveTemplate: (key: string, template: ClipTemplate) => chrome.storage.local.set({ [key]: template }),
  removeTemplate: (key: string) => chrome.storage.local.remove(key),
  get share() {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      ? (data: ShareData) => navigator.share(data)
      : undefined;
  },
};

export type CaptureServices = typeof browser;
const CaptureContext = createContext<CaptureServices>(browser);
export const CaptureProvider = CaptureContext.Provider;

export function useCapture() {
  return useContext(CaptureContext);
}

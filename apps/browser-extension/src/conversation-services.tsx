import { createContext, useContext } from 'react';
import type { readConversations } from '@rezics/conversation-export';
import type { Job } from './bundle';
import { download, runJob } from './files';
import { createDocument } from './google';
import { listSaved, loadSaved, searchSaved, updateSaved, type RecordItem } from './library-store';
import { sendToStudio } from './studio';

export interface ConversationServices {
  listSaved: typeof listSaved;
  observeSaved?: (update: () => void) => () => void;
  searchSaved: typeof searchSaved;
  loadSaved: typeof loadSaved;
  updateSaved(add: RecordItem[], remove: string[]): Promise<void>;
  takeSavedId(): string | undefined | Promise<string | undefined>;
  selectFiles(input: HTMLInputElement, files?: File[], provider?: 'perplexity'): File[] | undefined;
  readFiles(job: Extract<Job, { type: 'import' }>, signal: AbortSignal): ReturnType<typeof readConversations>;
  bundleFiles(job: Extract<Job, { type: 'bundle' }>, signal: AbortSignal): Promise<Blob>;
  download: typeof download;
  copy(text: string): Promise<void>;
  print(): void;
  sendToStudio: typeof sendToStudio;
  createDocument?: typeof createDocument;
}

const conversations = createContext<ConversationServices>({
  listSaved,
  searchSaved,
  loadSaved,
  updateSaved,
  takeSavedId() {
    const id = /^#saved=([a-f0-9]{64})$/.exec(location.hash)?.[1];
    if (id) history.replaceState(null, '', location.pathname + location.search);
    return id;
  },
  selectFiles(input, files) {
    if (!files) input.click();
    return files;
  },
  readFiles: runJob,
  bundleFiles: runJob,
  download,
  copy: (text) => navigator.clipboard.writeText(text),
  print: () => window.print(),
  sendToStudio,
  createDocument: import.meta.env.GOOGLE_DOCS ? createDocument : undefined,
});

export const ConversationProvider = conversations.Provider;

export function useConversations() {
  return useContext(conversations);
}

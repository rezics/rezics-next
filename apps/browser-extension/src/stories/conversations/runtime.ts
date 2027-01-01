import { readConversations } from '@rezics/conversation-export';
import { bundle } from '../../bundle';
import type { ConversationServices } from '../../conversation-services';
import { identify, matchesSaved, newestFirst, savedPage, type RecordItem } from '../../library-store';
import { studioAccessDeclined } from '../../studio';
import { fieldLog, notebook, sampleFiles, takeout } from './records';

interface Options {
  records?: ReturnType<typeof notebook>;
  device?: 'empty' | 'large' | 'survey';
  openTakeout?: boolean;
  denyStudioOnce?: boolean;
  googleDocs?: boolean;
}

export function createConversations(record: (message: string) => void, options: Options = {}): ConversationServices {
  const listeners = new Set<() => void>();
  let requested: string | undefined;
  let denyStudio = options.denyStudioOnce;
  let pending: Promise<Map<string, RecordItem>> | undefined;

  async function seed() {
    const saved = new Map<string, RecordItem>();
    if (options.device === 'empty') return saved;
    const { items } = await readConversations([takeout()]);
    const gemini = await identify(items[0]!);
    if (options.openTakeout) requested = gemini.id;
    const entries = Object.values(options.records ?? notebook());
    if (options.device === 'large') entries.push(...fieldLog());
    if (options.device === 'survey') {
      for (const entry of fieldLog()) {
        entry.conversation.title = 'Coast survey · ' + entry.conversation.title;
        entries.push(entry);
      }
    }
    for (const row of await Promise.all(entries.map(identify))) saved.set(row.id, row);
    saved.set(gemini.id, gemini);
    let time = Date.UTC(2026, 5, 22);
    for (const row of saved.values()) row.savedAt = time--;
    return saved;
  }
  function device() {
    return (pending ??= seed());
  }

  async function listSaved() {
    return Array.from((await device()).values(), ({ item, ...summary }) => summary).sort(newestFirst);
  }

  return {
    listSaved,
    observeSaved(update) {
      listeners.add(update);
      return () => listeners.delete(update);
    },
    async searchSaved(query, after, signal) {
      const rows = await listSaved();
      signal?.throwIfAborted();
      const term = query.trim().toLowerCase();
      return savedPage(
        rows.filter(
          (row) =>
            (!after || row.savedAt! < after[0] || (row.savedAt === after[0] && row.id < after[1])) &&
            matchesSaved(row, term),
        ),
      );
    },
    async loadSaved(id) {
      const row = (await device()).get(id);
      if (!row) throw new Error('This conversation was removed.');
      return structuredClone(row.item);
    },
    async updateSaved(add, remove) {
      const saved = await device();
      for (const row of add) saved.set(row.id, structuredClone(row));
      for (const id of remove) saved.delete(id);
      for (const update of listeners) update();
    },
    async takeSavedId() {
      if (options.openTakeout) await device();
      const id = requested;
      requested = undefined;
      return id;
    },
    selectFiles(_input, _files, provider) {
      const files = sampleFiles(provider);
      record('Opened ' + files.map((file) => file.name).join(', '));
      return files;
    },
    async readFiles({ files, provider }, signal) {
      signal.throwIfAborted();
      const data = await readConversations(files, { provider: provider ?? 'auto' });
      signal.throwIfAborted();
      return data;
    },
    async bundleFiles({ items, format, media }, signal) {
      signal.throwIfAborted();
      const file = await bundle(items, format, media);
      signal.throwIfAborted();
      return file;
    },
    download(name, file) {
      record('Download · ' + name + ' · ' + file.size + ' bytes');
    },
    async copy(text) {
      record('Copied ' + text.length + ' characters');
    },
    print() {
      record('Print preview requested');
    },
    async sendToStudio(conversation) {
      if (denyStudio) {
        denyStudio = false;
        record('Studio access declined');
        throw new Error(studioAccessDeclined);
      }
      record('Studio draft · ' + conversation.title + ' · ' + conversation.messages.length + ' messages');
    },
    createDocument: options.googleDocs
      ? async (conversation) => {
          record('Google Docs · ' + conversation.title);
          return 'https://docs.google.com/document/d/example/edit';
        }
      : undefined,
  };
}

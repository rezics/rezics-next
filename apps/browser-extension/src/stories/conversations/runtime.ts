import { readConversations } from '@rezics/conversation-export';
import { bundle } from '../../bundle';
import type { ConversationServices } from '../../conversation-services';
import { identify, type RecordItem } from '../../library-store';
import { studioAccessDeclined } from '../../studio';
import { fieldLog, notebook, sampleFiles, takeout } from './records';

interface Options {
  records?: ReturnType<typeof notebook>;
  device?: 'empty' | 'large';
  openTakeout?: boolean;
  denyStudioOnce?: boolean;
  googleDocs?: boolean;
}

export function createConversations(record: (message: string) => void, options: Options = {}): ConversationServices {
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
    for (const row of await Promise.all(entries.map(identify))) saved.set(row.id, row);
    saved.set(gemini.id, gemini);
    return saved;
  }
  function device() {
    return (pending ??= seed());
  }

  return {
    async listSaved() {
      return Array.from((await device()).values(), ({ item, ...summary }) => summary);
    },
    async loadSaved(id) {
      const row = (await device()).get(id);
      if (!row) throw new Error('This conversation was removed. Refresh the list.');
      return structuredClone(row.item);
    },
    async updateSaved(add, remove) {
      const saved = await device();
      for (const row of add) saved.set(row.id, structuredClone(row));
      for (const id of remove) saved.delete(id);
      record('Saved conversations on this device · ' + saved.size);
    },
    takeSavedId() {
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

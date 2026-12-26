import type { ConversationImport, ConversationFormat } from '@rezics/conversation-export';
import { writeConversation } from '@rezics/conversation-export';
import { strToU8, zipSync } from 'fflate';

const formatLabels = {
  json: 'REZICS JSON',
  md: 'Markdown',
  txt: 'Plain text',
  html: 'Offline HTML',
  docx: 'Word document',
  jsonl: 'JSON Lines',
} satisfies Record<ConversationFormat, string>;
export const formats = (Object.keys(formatLabels) as ConversationFormat[]).map((value) => ({
  value,
  label: formatLabels[value],
}));

export function safeName(title: string) {
  // Treat every name in a source archive as untrusted, including separators and direction controls.
  return (
    Array.from(
      title
        .normalize('NFC')
        .replace(/[^\p{Letter}\p{Number}_ -]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
      .slice(0, 54)
      .join('') || 'conversation'
  );
}

export async function bundle(items: ConversationImport[], format: ConversationFormat, media: boolean) {
  const files: Record<string, Uint8Array> = Object.create(null);
  let total = 0;
  function add(name: string, bytes: Uint8Array) {
    total += bytes.length;
    if (total > 128 * 1024 * 1024)
      throw new Error('Select fewer conversations or omit media. A bundle can contain 128 MiB before compression.');
    files[name] = bytes;
  }
  for (const [index, item] of items.entries()) {
    const path = String(index + 1).padStart(4, '0') + '-' + safeName(item.conversation.title);
    add(path + '/conversation.' + format, writeConversation(item.conversation, format));
    if (!media || !item.media?.length) continue;
    const indexEntries = [];
    for (const [n, asset] of item.media.entries()) {
      const ext = /^media-\d+\.(png|jpg|webp|gif|wav|ogg|mp3|mp4)$/.exec(asset.name)?.[1] ?? 'bin';
      const name = 'media-' + (n + 1) + '.' + ext;
      add(path + '/' + name, new Uint8Array(await asset.file.arrayBuffer()));
      indexEntries.push({ messageId: asset.messageId, name, type: asset.file.type });
    }
    add(path + '/media.json', strToU8(JSON.stringify(indexEntries, null, 2)));
  }
  return new Blob([Uint8Array.from(zipSync(files, { level: 4 }))], { type: 'application/zip' });
}

export type Job =
  | { type: 'import'; files: File[]; provider?: 'perplexity' }
  | { type: 'bundle'; items: ConversationImport[]; format: ConversationFormat; media: boolean };

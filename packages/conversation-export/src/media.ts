import type { ConversationImport as Imported } from '@rezics/document/conversation-import';
import { MiB, safePath, utf8, type Entry } from './zip.ts';

export type ConversationMedia = { messageId: string; name: string; file: Blob };
export type ConversationImport = Imported & { media?: ConversationMedia[] };
export type Reference = { messageId: string; id: string; type?: string };

function signature(bytes: Uint8Array) {
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return ['image/png', 'png'] as const;
  if (head.startsWith('\xff\xd8\xff')) return ['image/jpeg', 'jpg'] as const;
  if (/^GIF8[79]a/.test(head)) return ['image/gif', 'gif'] as const;
  if (head.startsWith('RIFF') && head.endsWith('WEBP')) return ['image/webp', 'webp'] as const;
  if (head.startsWith('RIFF') && head.endsWith('WAVE')) return ['audio/wav', 'wav'] as const;
  if (head.startsWith('OggS')) return ['audio/ogg', 'ogg'] as const;
  if (head.slice(4, 8) === 'ftyp' && /^(isom|mp4[12]|avc1)$/.test(head.slice(8))) return ['video/mp4', 'mp4'] as const;
  if (head.startsWith('ID3') || head.startsWith('\xff\xfb')) return ['audio/mpeg', 'mp3'] as const;
  return undefined;
}

// Only match explicit IDs from visible messages, within the same ZIP.
// Ambiguous names never select an arbitrary user's upload.
export function mediaIndex(entries: Entry[]) {
  const paths = new Map<string, Entry>();
  const fileIds = new Map<string, Entry | null>();
  for (const entry of entries) {
    paths.set(entry.name, entry);
    const base = entry.name.split('/').at(-1)!;
    const key = /^file[-_][a-zA-Z0-9]+(?=[-_.]|$)/.exec(base)?.[0];
    if (key) fileIds.set(key, fileIds.has(key) ? null : entry);
  }
  return { paths, fileIds };
}

async function nativeRefs(manifest: Entry, item: ConversationImport, budget: { data: number }) {
  const cost = Math.max(manifest.compressed, manifest.size);
  if (cost > 64 * 1024 || cost > budget.data) throw new RangeError('Media manifest exceeds its limit.');
  budget.data -= cost;
  const value: unknown = JSON.parse(utf8.decode(await manifest.read()));
  if (!Array.isArray(value) || value.length > 128) throw new TypeError('Invalid media manifest.');
  const messages = new Set(item.conversation.messages.map((m) => m.id));
  const seen = new Set<string>();
  const refs: Reference[] = [];
  for (const row of value) {
    if (
      !messages.has(row?.messageId) ||
      typeof row?.name !== 'string' ||
      typeof row?.type !== 'string' ||
      !/^media-(?:[1-9]\d?|1[01]\d|12[0-8])\.(?:png|jpg|webp|gif|wav|ogg|mp3|mp4)$/.test(row.name) ||
      seen.has(row.name)
    )
      continue;
    seen.add(row.name);
    refs.push({ messageId: row.messageId, id: row.name, type: row.type });
  }
  if (refs.length < value.length) item.warnings.push('Invalid media references were skipped.');
  return refs;
}

export async function attachMedia(
  item: ConversationImport,
  refs: Reference[],
  index: ReturnType<typeof mediaIndex>,
  budget: { media: number; data: number },
  source: string,
  native: boolean,
) {
  const folder = source.slice(0, source.lastIndexOf('/') + 1);
  if (native) {
    if (!/^conversation\.jsonl?$/.test(source.slice(folder.length))) return;
    const manifest = index.paths.get(folder + 'media.json');
    if (!manifest) return;
    try {
      refs = await nativeRefs(manifest, item, budget);
    } catch {
      item.warnings.push('Skipped an invalid, damaged or oversized media manifest.');
      return;
    }
  }
  const media: ConversationMedia[] = [];
  for (const { messageId, id, type: declared } of refs.slice(0, 128)) {
    if (!safePath(id) || id.includes('/')) continue;
    const entry =
      !native && item.conversation.source === 'ChatGPT' ? index.fileIds.get(id) : index.paths.get(folder + id);
    if (!entry) continue;
    const cost = Math.max(entry.compressed, entry.size);
    if (cost > 8 * MiB || cost > budget.media) continue;
    budget.media -= cost;
    try {
      const data = await entry.read();
      const format = signature(data);
      if (!format) continue;
      const [type, extension] = format;
      if (native && (declared !== type || !id.endsWith('.' + extension))) continue;
      media.push({
        messageId,
        name: 'media-' + (media.length + 1) + '.' + extension,
        file: new Blob([data], { type }),
      });
    } catch {
      // A damaged attachment must not prevent review of the text.
    }
  }
  if (media.length) item.media = media;
  if (media.length < refs.length)
    item.warnings.push('Some referenced files are missing, unsupported, ambiguous or over the media limit.');
}

import { fromPlainText } from '@rezics/document';
import { createTextEpub, type EpubEntry } from '@rezics/document/epub-publication';
import type { EpubProof } from './manuscript-epub';

function compile({ title, entries }: EpubProof) {
  const contents: EpubEntry[] = [];
  const levels = [contents];
  const rights: string[] = [];
  let language = 'und';
  let lines = 0;
  for (const entry of entries) {
    const parent = levels[entry.depth]!;
    if (entry.kind === 'part') {
      const children: EpubEntry[] = [];
      parent.push({ kind: 'part', title: entry.title, children });
      levels[entry.depth + 1] = children;
      continue;
    }
    // Bound paragraph allocation even for a short manuscript made entirely of line breaks.
    if (++lines > 50_000) throw new Error();
    for (const char of entry.text) if ((char === '\n' || char === '\r') && ++lines > 50_000) throw new Error();
    if (language === 'und') language = entry.language;
    rights.push(entry.title + ' · ' + entry.licence);
    parent.push({
      kind: 'chapter',
      title: entry.title,
      language: entry.language,
      document: fromPlainText(entry.text),
    });
  }
  return createTextEpub(
    { identifier: 'urn:uuid:' + crypto.randomUUID(), title, language, rights: rights.join('\n'), contents },
    true,
  );
}

globalThis.addEventListener(
  'message',
  ({ data }: MessageEvent<EpubProof>) => {
    try {
      const archive = compile(data);
      globalThis.postMessage(archive.buffer, { transfer: [archive.buffer] });
    } catch {
      globalThis.postMessage(null);
    }
  },
  { once: true },
);

import { sectionName, type ExportRow, type ManuscriptFormat } from './manuscript-export-text';

type Part = { kind: 'part'; title: string; depth: number };
type Chapter = {
  kind: 'chapter';
  title: string;
  depth: number;
  text: string;
  language: string;
  licence: string;
};

export type EpubProof = { title: string; entries: (Chapter | Part)[] };

// Project the exact reviewed words, never the source notes, snapshot or private identifiers.
// Defer each group until it has a chapter. EPUB navigation drops groups with no links.
export function proofContents(rows: ExportRow[], format: ManuscriptFormat, byline: string) {
  const entries: EpubProof['entries'] = [];
  const parents: Part[] = [];
  let emitted = 0;
  for (const row of rows) {
    const title = sectionName(row, format);
    const { depth } = row;
    parents.length = depth;
    emitted = Math.min(emitted, depth);
    if ('part' in row) {
      parents.push({ kind: 'part', title, depth });
      continue;
    }
    while (emitted < depth) entries.push(parents[emitted++]!);
    entries.push({
      kind: 'chapter',
      depth,
      title,
      text: !row.number && byline ? byline + '\n' + row.text : row.text,
      language: row.language || 'und',
      licence: row.licence,
    });
  }
  return entries;
}

export function packageProof(proof: EpubProof, signal: AbortSignal) {
  return new Promise<{ filename: string; blob: Blob }>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./manuscript-epub.worker.ts', import.meta.url), { type: 'module' });
    const timeout = window.setTimeout(() => finish(), 30_000);
    function finish(data?: unknown) {
      clearTimeout(timeout);
      worker.terminate();
      signal.removeEventListener('abort', stop);

      if (data instanceof ArrayBuffer && data.byteLength) {
        const name = Array.from(proof.title.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_'))
          .slice(0, 48)
          .join('');
        resolve({ filename: 'Proof-' + name + '.epub', blob: new Blob([data], { type: 'application/epub+zip' }) });
      } else reject(new Error('EPUB unavailable'));
    }
    const stop = () => finish();
    signal.addEventListener('abort', stop, { once: true });
    worker.onerror = worker.onmessageerror = stop;
    worker.onmessage = ({ data }) => finish(data);
    try {
      worker.postMessage(proof);
    } catch {
      stop();
    }
  });
}

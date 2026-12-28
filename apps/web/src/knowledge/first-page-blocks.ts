import {
  identifiableNodeNames,
  normalizeDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { pastedChapter } from '../books/reader/address';
import { browserPublicOrigin } from '../shell/origin';
import type { MemoReceipt } from './memo';
import type { MemoSelection } from './memo-export';
import { searchableMemoText } from './memo-selection';
import type { NotebookMemoReader } from './memo-source';

export const firstPageLimit = 10;
export type MemoSection = { selection: MemoSelection; body: DocumentSnapshot };

function copy(node: DocumentNode, origin: string): DocumentNode {
  return {
    ...node,
    ...(identifiableNodeNames.has(node.type) && { attrs: { ...node.attrs, id: crypto.randomUUID() } }),
    ...(node.marks && {
      marks: node.marks.flatMap((mark) => {
        if (mark.type !== 'link') return [mark];
        const href = mark.attrs?.href;
        // Only Reader's complete public chapter address can cross from a saved report.
        const chapter = typeof href === 'string' && pastedChapter(href, origin);
        return chapter && href === origin + chapter ? [{ type: 'link', attrs: { href } }] : [];
      }),
    }),
    ...(node.content && { content: node.content.map((child) => copy(child, origin)) }),
  };
}

/** Resolve only chosen heads. Hold at most one page of editable blocks, with fresh block IDs. */
export async function readPageMemos(
  selected: readonly MemoReceipt[],
  reader: NotebookMemoReader,
  current: () => boolean,
  progress: (index: number) => void,
  reviewed?: readonly MemoSection[],
) {
  if (!selected.length || selected.length > firstPageLimit) return;
  const sections: MemoSection[] = [];
  let bytes = 0;
  for (const [index, row] of selected.entries()) {
    if (!current()) return;
    progress(index);
    const read = await reader
      .read({ kind: 'read', memoId: row.memoId, resolveLinks: false })
      .catch(() => ({ state: 'unavailable' as const }));
    if (!current()) return;
    if (read.state === 'retired') return { state: 'retired' } as const;
    if (read.state !== 'detail') return { state: read.state === 'missing' ? 'missing' : 'retry', index } as const;
    const detail = read.detail;
    const { memoId, versionId, revisionId, savedAt, createdAt, originalCapturedAt } = detail;
    if (memoId !== row.memoId) return { state: 'missing', index } as const;
    const receipt = { memoId, versionId, revisionId };
    const source = searchableMemoText(receipt, detail);
    if (source.state !== 'ready') return { state: 'unsupported', index } as const;
    const selection = {
      ...receipt,
      savedAt,
      createdAt,
      originalCapturedAt,
      excerpt: source.text.slice(0, 160).replace(/[\uD800-\uDBFF]$/, ''),
    };
    if (row.versionId !== versionId || row.revisionId !== revisionId)
      return { state: 'changed', index, latest: selection } as const;
    const prior = reviewed?.[index];
    if (prior) {
      // The admitted memo revision is immutable. Reuse exactly the blocks shown in the preview.
      if (prior.selection !== row || prior.selection.savedAt !== savedAt)
        return { state: 'changed', index, latest: selection } as const;
      sections.push(prior);
      continue;
    }
    try {
      const body = normalizeDocument({
        ...detail.body,
        profile: 'blocks',
        doc: copy(detail.body.doc, browserPublicOrigin()),
      });
      bytes += new TextEncoder().encode(serializeDocument(body)).byteLength;
      if (bytes > 2 * 1024 * 1024) return { state: 'large', index } as const;
      sections.push({ selection, body });
    } catch {
      return { state: 'unsupported', index } as const;
    }
  }
  return { state: 'ready', sections } as const;
}

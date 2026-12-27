import { documentText, normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { MemoCapture, MemoDetail, MemoReceipt } from './memo';
import type { MemoOperations } from './memo-workspace';
import {
  memoPortableBytes,
  memoPortableLimit,
  memoPortableVersion,
  type PortableMemo,
  type PortableMemos,
} from './memo-portable-format';

export type MemoSelection = MemoReceipt & MemoCapture & { excerpt: string; savedAt: string };
export type MemoExportFormat = 'txt' | 'json';
export type MemoExportFile = { content: string; bytes: number; filename: string; mediaType: string };
export type MemoExportReview = {
  files: Record<MemoExportFormat, MemoExportFile | null>;
  omitted: { subjects: number; links: number; mentions: number };
  spoilers: boolean;
};
export type MemoExportFailure = { reason: 'changed' | 'missing' | 'retry' | 'limit'; index: number };
type Access = Pick<MemoOperations, 'read' | 'can' | 'current'>;

const byteLength = (value: string) => new TextEncoder().encode(value).byteLength;

/** Keep the author's text and structure. Never serialize a resolved label, mention target or link attributes. */
function portableBody(source: DocumentSnapshot, review: MemoExportReview) {
  if (source.profile !== 'text') throw new TypeError('Expected memo text');
  function visit(node: DocumentNode): DocumentNode {
    const marks = node.marks?.filter((mark) => {
      if (mark.type === 'spoiler') review.spoilers = true;
      if (mark.type !== 'link') return true;
      review.omitted.links++;
      return false;
    });
    if (node.type === 'mention') {
      review.omitted.mentions++;
      return { type: 'text', text: '@', ...(marks?.length ? { marks } : {}) };
    }
    return { ...node, ...(marks ? { marks } : {}), ...(node.content ? { content: node.content.map(visit) } : {}) };
  }
  return normalizeDocument({ ...source, doc: visit(source.doc) });
}

function project(detail: MemoDetail, review: MemoExportReview): PortableMemo {
  const { memoId, revisionId, versionId, createdAt, originalCapturedAt, savedAt, tags, pinned } = detail;
  review.omitted.subjects += detail.links.length;
  const body = portableBody(detail.body, review);
  return {
    memoId,
    revisionId,
    versionId,
    createdAt,
    ...(originalCapturedAt ? { originalCapturedAt } : {}),
    savedAt,
    tags,
    pinned,
    body,
  };
}

/** A single pass over selected active heads. Re-run on every disclosure, including a retry after a blocked save. */
export async function readMemoExport(
  access: Access,
  chosen: readonly MemoSelection[],
  current: () => boolean,
  progress: (index: number) => void,
): Promise<MemoExportReview | MemoExportFailure | null> {
  const valid = () => current() && access.current() && access.can('read');
  if (!valid()) return null;
  if (
    !chosen.length ||
    chosen.length > memoPortableLimit ||
    new Set(chosen.map((row) => row.memoId)).size !== chosen.length
  )
    return { reason: 'limit', index: 0 };

  const review: MemoExportReview = {
    files: { txt: null, json: null },
    omitted: { subjects: 0, links: 0, mentions: 0 },
    spoilers: false,
  };
  const envelope: PortableMemos = { version: memoPortableVersion, memos: [] };
  const text: string[] = [];
  let jsonBytes = byteLength(JSON.stringify(envelope));
  let textBytes = 0;
  const batch = chosen.length > 1;
  for (const [index, expected] of chosen.entries()) {
    if (!valid()) return null;
    progress(index);
    try {
      const result = await access.read({ kind: 'read', memoId: expected.memoId, resolveLinks: false });
      if (!valid() || result.state === 'retired') return null;
      if (result.state !== 'detail') return { reason: result.state === 'missing' ? 'missing' : 'retry', index };
      const { detail } = result;
      if (
        detail.memoId !== expected.memoId ||
        detail.revisionId !== expected.revisionId ||
        detail.versionId !== expected.versionId ||
        detail.createdAt !== expected.createdAt ||
        detail.originalCapturedAt !== expected.originalCapturedAt ||
        detail.savedAt !== expected.savedAt
      )
        return { reason: 'changed', index };
      const memo = project(detail, review);
      const plain = documentText(memo.body);
      const part = batch ? `--- ${memo.savedAt} ---\n${plain}` : plain;
      textBytes += byteLength(part) + (index ? 2 : 0);
      jsonBytes += byteLength(JSON.stringify(memo)) + (index ? 1 : 0);
      if (jsonBytes > memoPortableBytes && textBytes > memoPortableBytes) return { reason: 'limit', index };
      if (textBytes <= memoPortableBytes) text.push(part);
      if (jsonBytes <= memoPortableBytes) envelope.memos.push(memo);
      else envelope.memos.length = 0;
    } catch {
      return { reason: 'retry', index };
    }
  }
  // A generic name keeps private text, account and memo identifiers out of device download history.
  const date = new Date(chosen[0]!.savedAt).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + 'Z';
  const name = batch ? `memos-${date}-${chosen.length}` : `memo-${date}`;
  if (textBytes <= memoPortableBytes)
    review.files.txt = {
      content: text.join('\n\n'),
      bytes: textBytes,
      filename: `${name}.txt`,
      mediaType: 'text/plain;charset=utf-8',
    };
  if (jsonBytes <= memoPortableBytes)
    review.files.json = {
      content: JSON.stringify(envelope),
      bytes: jsonBytes,
      filename: `${name}.json`,
      mediaType: 'application/json',
    };
  return review;
}

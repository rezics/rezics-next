import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { documentVersion, normalizeDocument, withDocumentIds, type DocumentNode } from '@rezics/document';
import type { ReportPosition } from '../books/reader/report-passage';
import { reportParagraphId } from './report-passages';
import { m } from '../paraglide/messages.js';
import type { MemoIntent } from './memo';
import { useMemoAccess } from './memo-access';
import { memoOwner, openSavedMemo } from './memo-return';

export type ReadingSection = {
  links: { label: string; href: string | undefined; position: ReportPosition | undefined }[];
  comment: string;
};

async function readingNote(title: string, sections: ReadingSection[]) {
  const content: DocumentNode[] = [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: title }] }];
  for (const { links, comment } of sections) {
    for (const { label, href, position } of links) {
      if (!href || !position) throw new Error('Missing chapter reference');
      content.push({
        type: 'paragraph',
        attrs: { id: await reportParagraphId(label, href, position) },
        content: [{ type: 'text', text: label, marks: [{ type: 'link', attrs: { href } }] }],
      });
    }
    if (!comment) continue;
    for (const text of comment.split('\n')) {
      content.push({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) });
    }
  }
  return normalizeDocument({
    version: documentVersion,
    profile: 'text',
    doc: withDocumentIds({ type: 'doc', content }),
  });
}

export type SavedReadingMemo = { key: string; memoId: string };
type Attempt = SavedReadingMemo | { key: string; intent: MemoIntent };

/** Private comments and write retries stay with this mounted directory. Only an acknowledged coordinate may travel. */
export function useReadingMemo(
  reader: string | null,
  title: string,
  sections: ReadingSection[] | undefined,
  resume: SavedReadingMemo | undefined,
) {
  const router = useRouter();
  const { access, owner, retired, viewer, client, value, locale } = useMemoAccess(false);
  const sending = useRef(false);
  const [attempt, setAttempt] = useState<Attempt>(resume);
  const key = JSON.stringify([title.trim(), sections]);
  const same = attempt?.key === key ? attempt : undefined;
  const memoId = same && 'memoId' in same ? same.memoId : undefined;
  const retry = same && 'intent' in same ? same.intent : undefined;
  const admitted = access && viewer === reader && owner !== retired && access.can('create');
  if (!admitted) return;

  async function save(signal: AbortSignal, current: () => boolean = () => true) {
    if (sending.current || !access?.current() || !access.can('create') || !title.trim() || !sections?.length || memoId)
      return '';
    let intent = retry;
    if (!intent) {
      const prepared = await access.prepare();
      if (signal.aborted || !access.current()) return '';
      if (prepared.state !== 'ready') return m.knowledge_private_unavailable();
      try {
        const body = await readingNote(title.trim(), sections);
        if (signal.aborted || !access.current() || sending.current) return '';
        intent = {
          change: { kind: 'create', body },
          binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() },
        };
      } catch {
        return m.knowledge_memo_rejected();
      }
    }
    if (signal.aborted || !current() || !access.current() || !access.can('create')) return '';
    sending.current = true;
    const outcome = await access.write(intent).finally(() => {
      sending.current = false;
    });
    if (!access.current() || outcome.state === 'retired') return '';
    if (outcome.state === 'acknowledged') {
      setAttempt({ key, memoId: outcome.receipt.memoId });
      return '';
    }
    if (retry || outcome.state === 'uncertain') {
      setAttempt({ key, intent });
      return m.knowledge_private_uncertain();
    }
    return outcome.state === 'unavailable' ? m.knowledge_private_unavailable() : m.knowledge_memo_rejected();
  }
  const open =
    memoId && access.can('read')
      ? () => openSavedMemo(router, client, locale, memoOwner(value.observation?.id, locale), access.current, memoId)
      : undefined;
  return {
    save,
    open,
    saved: !!memoId,
    retry: !!retry,
    another: !!attempt && !same,
    acknowledged: attempt && 'memoId' in attempt ? attempt : undefined,
    clear: () => setAttempt(undefined),
  };
}

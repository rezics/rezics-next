import { fromPlainText } from '@rezics/document';
import type { Locale } from '../paraglide/runtime.js';
import { hostedBookNative, hostedRootAppendNative } from './hosted-actions';
import {
  sameHostedTarget,
  sameHostedViewer,
  type HostedOwnerViewer,
  type HostedDocumentTarget,
} from './hosted-contract';
import { hostedOccurrenceId } from './hosted-structure';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptItem, ManuscriptView } from './manuscript-contract';

type Address = { catalogueId: string; expectedViewer: HostedOwnerViewer; locale: Locale };
type Add = Address & {
  csrfToken: string;
  expectedRevisionId: string;
  current: () => boolean;
  title: string;
} & ({ manuscript: ManuscriptItem } | { prose: string });
type Receipt = { revisionId: string; occurrenceId: string; title: string };
export type AddResult = Receipt | 'unavailable' | 'retry' | 'stale' | 'saved';

export async function inspectDraft(
  address: Address,
  draft: ManuscriptItem,
  signal: AbortSignal,
): Promise<ManuscriptView | 'stale' | 'unavailable'> {
  const result = await manuscriptNative.readDocument({ ...address, documentId: draft.documentId }, signal);
  if (!result.ok || result.value.authorId !== address.expectedViewer.accountId) return 'unavailable';
  if (!sameHostedTarget(draft, result.value)) return 'stale';
  return result.value;
}

/** Preserve both commands across transport failures. A known saved document is never created again. */
export function addChapter(input: Add) {
  const { catalogueId, expectedViewer, locale, expectedRevisionId, csrfToken, title, current } = input;
  const idempotencyKey = crypto.randomUUID();
  const create =
    'prose' in input
      ? {
          catalogueId,
          expectedViewer,
          locale,
          idempotencyKey: crypto.randomUUID(),
          body: {
            title,
            body: fromPlainText(input.prose, 'blocks'),
            licence: 'LicenseRef-rezics-terms',
            subjectIds: [],
          },
        }
      : null;
  let target: HostedDocumentTarget | undefined;
  let started = false;
  return async (signal: AbortSignal): Promise<AddResult> => {
    const active = () => !signal.aborted && current();
    try {
      if (!active()) return 'unavailable';
      const occurrenceId = await hostedOccurrenceId(catalogueId, idempotencyKey);
      if (!started) {
        const owner = await hostedBookNative.readOwn(expectedViewer.accountId, catalogueId, signal, expectedViewer);
        if (
          !active() ||
          !owner.ok ||
          !sameHostedViewer(owner.value.viewer, expectedViewer) ||
          owner.value.item.threadId !== null ||
          owner.value.item.catalogueId !== catalogueId
        )
          return 'unavailable';
        if (owner.value.item.headRevisionId !== expectedRevisionId) return 'stale';
        if ('manuscript' in input) {
          const { documentId, revisionId, sha256 } = input.manuscript;
          const document = await inspectDraft({ catalogueId, expectedViewer, locale }, input.manuscript, signal);
          if (!active()) return 'unavailable';
          if (typeof document === 'string') return document;
          target = { catalogueId, documentId, revisionId, sha256 };
        }
      }
      if (!active()) return 'unavailable';
      if (create && !target) {
        const replay = started;
        started = true;
        const saved = await manuscriptNative.createDocument(create, signal, csrfToken);
        if (!saved.ok)
          return saved.error.kind === 'uncertain' || (replay && saved.error.kind === 'unavailable')
            ? 'retry'
            : 'unavailable';
        if (saved.value.catalogueId !== catalogueId || saved.value.documentId === catalogueId) return 'retry';
        target = saved.value;
      }
      if (!active() || !target) return 'unavailable';
      started = true;
      const appended = await hostedRootAppendNative.appendRootChapter(
        {
          catalogueId,
          idempotencyKey,
          expectedViewer,
          body: { title, occurrenceId, expectedRevisionId, target },
        },
        signal,
        csrfToken,
      );
      if (!appended.ok) {
        const { kind } = appended.error;
        if (kind === 'uncertain' || kind === 'unavailable') return 'retry';
        return create ? 'saved' : kind === 'stale' ? 'stale' : 'unavailable';
      }
      const { revisionId } = appended.value;
      if (appended.value.catalogueId !== catalogueId || expectedRevisionId === revisionId) return 'retry';
      return { revisionId, occurrenceId, title };
    } catch {
      return started ? 'retry' : 'unavailable';
    }
  };
}

export async function draftDocuments(address: Address, cursor: string | null, signal: AbortSignal) {
  const result = await manuscriptNative.listDocuments({ ...address, cursor }, signal);
  if (!result.ok) throw new Error('Draft list unavailable');
  const { items, nextCursor } = result.value;
  return {
    items: items.filter((item) => item.catalogueId === address.catalogueId && item.documentId !== address.catalogueId),
    nextCursor,
  };
}

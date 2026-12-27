import { documentTextOutsideSpoilers } from '@rezics/document';
import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { KnowledgeIdentity, KnowledgeDetails, knowledgeControl } from '../workspace';
import { ReferencePassages, savedPassages } from '../reference-passages';
import { PassagePreview } from '../passage-preview';
import { referenceCopy } from '../reference-copy';
import { portableBlock, type RowReference, type Study } from './records';
import type { NoteAccess } from './note-access';
import type { TableCopy } from './copy';

export function liveNote({ notebookId, target }: RowReference): RowReference {
  return { notebookId, target: { kind: 'document', documentId: target.documentId } };
}

export function noteKind({ target }: RowReference) {
  if (target.kind === 'document') return m.knowledge_reference_live();
  return target.blockId
    ? m.knowledge_reference_exact() + ' · ' + m.knowledge_public_compare_passage()
    : m.knowledge_reference_exact();
}

export function NoteIdentity({ note }: { note: RowReference }) {
  const locale = getLocale();
  const ref = referenceCopy(locale);
  const { target } = note;
  return (
    <KnowledgeDetails label={ref.details}>
      <dl className="space-y-2">
        <KnowledgeIdentity locale={locale} label={ref.privateNotebook} value={note.notebookId} />
        <KnowledgeIdentity locale={locale} label={ref.documentId} value={target.documentId} />
        {target.kind === 'revision' && (
          <>
            <KnowledgeIdentity locale={locale} label={ref.revisionId} value={target.revisionId} />
            <KnowledgeIdentity locale={locale} label={ref.digest} value={target.sha256} />
            {target.blockId && <KnowledgeIdentity locale={locale} label={ref.passage} value={target.blockId} />}
          </>
        )}
      </dl>
    </KnowledgeDetails>
  );
}

// Keep only the selected text projection. A failed exact read never initiates a live read.
export async function reviewNote(note: RowReference, access: NoteAccess, suffix: string) {
  const result = await access.inspect(note);
  if (result.state !== 'ready' || !access.current()) return null;
  const { documentId, revisionId, sha256, title } = result;
  const blockId = note.target.kind === 'revision' ? note.target.blockId : undefined;
  const preview = documentTextOutsideSpoilers(result.body).join('\n\n');
  const passages = savedPassages(result.body, blockId);
  passages.items = passages.items.filter((item) => portableBlock(item.id));
  const selected = passages.items.find((row) => row.id === blockId);
  if (blockId && !selected) return null;
  const exact = { notebookId: note.notebookId, target: { kind: 'revision' as const, documentId, revisionId, sha256 } };
  const current = note.target.kind === 'document' ? result : await access.inspect(liveNote(note));
  if (!access.current() || (current.state !== 'ready' && current.state !== 'unavailable')) return null;
  return {
    note,
    exact,
    title,
    suffix,
    preview,
    passages,
    selected,
    latest: current.state === 'ready' ? { title: current.title, revisionId: current.revisionId } : null,
  };
}
export type Review = NonNullable<Awaited<ReturnType<typeof reviewNote>>>;

export function NoteReview({
  review,
  saved,
  copy,
  save,
  latest,
}: {
  review: Review;
  saved: RowReference | undefined;
  copy: TableCopy;
  save: (note: RowReference) => void;
  latest: () => void;
}) {
  const { title, suffix, note, exact, passages, latest: head } = review;
  const [selection, setSelection] = useState(review.selected);
  const confirm = useRef<HTMLButtonElement>(null);
  const follows =
    saved?.target.kind === 'document' &&
    saved.notebookId === note.notebookId &&
    saved.target.documentId === note.target.documentId;
  const old = head && head.revisionId !== exact.target.revisionId;
  const pinned = { ...exact, target: { ...exact.target, ...(selection ? { blockId: selection.id } : {}) } };
  const locale = getLocale();
  const text = referenceCopy(locale);
  return (
    <>
      <div>
        <p className="text-base font-semibold">
          <bdi>{title + suffix}</bdi>
        </p>
        <p className="text-sm text-muted-foreground">
          {follows && text.live + ' · '}
          {head ? (
            old ? (
              <>
                {copy.older} <bdi>{head.title}</bdi>
              </>
            ) : (
              m.knowledge_private_native_version()
            )
          ) : (
            copy.unknownHead
          )}
        </p>
      </div>
      <PassagePreview text={selection?.text ?? passages.items[0]?.text} />
      <KnowledgeDetails label={m.knowledge_private_review()}>
        <p tabIndex={0} dir="auto" className="max-h-64 overflow-auto whitespace-pre-wrap leading-relaxed">
          {review.preview || m.knowledge_backlinks_empty_preview()}
        </p>
      </KnowledgeDetails>
      <NoteIdentity note={pinned} />
      {note.target.kind === 'revision' ? (
        <>
          <p>{text.exactHint}</p>
          <Button type="button" variant="outline" className={knowledgeControl} onClick={latest}>
            {m.knowledge_backlinks_choose()}
          </Button>
        </>
      ) : (
        <>
          <div className="space-y-1">
            <Button ref={confirm} type="button" className={knowledgeControl} onClick={() => save(pinned)}>
              {selection ? m.knowledge_reference_cite() : m.knowledge_reference_localConfirm()}
            </Button>
            <p className="text-muted-foreground">
              {selection ? text.passage + ' ' + selection.number : text.whole} · {text.exactHint}
            </p>
          </div>
          {selection ? (
            <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => setSelection(undefined)}>
              {text.whole}
            </Button>
          ) : (
            <div className="space-y-1">
              {!follows && (
                <Button
                  type="button"
                  className={knowledgeControl}
                  variant="outline"
                  onClick={() => save(liveNote(note))}
                >
                  {m.knowledge_reference_liveConfirm()}
                </Button>
              )}
              <p className="text-muted-foreground">{text.liveHint}</p>
            </div>
          )}
          <KnowledgeDetails label={m.knowledge_block_citation_choose()}>
            <ReferencePassages
              passages={passages}
              sameRevision={false}
              locale={locale}
              anchor={selection?.id}
              choose={(id) => {
                setSelection(passages.items.find((p) => p.id === id));
                requestAnimationFrame(() => {
                  confirm.current?.focus({ preventScroll: true });
                  confirm.current?.scrollIntoView({ block: 'center' });
                });
              }}
            />
          </KnowledgeDetails>
        </>
      )}
    </>
  );
}

export function OtherRecords({
  rows,
  row,
  note,
  copy,
}: {
  rows: Study[];
  row: Study;
  note: RowReference;
  copy: TableCopy;
}) {
  const [start, setStart] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  function page(next: number) {
    setStart(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: 'start' });
  }
  const peers = rows.filter(
    (item) =>
      item.id !== row.id &&
      item.reference?.notebookId === note.notebookId &&
      item.reference.target.documentId === note.target.documentId,
  );
  if (!peers.length) return null;
  return (
    <KnowledgeDetails label={copy.sameNote + ' · ' + peers.length}>
      <ul ref={list} tabIndex={-1} className="divide-y divide-border">
        {peers.slice(start, start + 6).map((item) => (
          <li className="py-2" key={item.id}>
            #{item.id} · <bdi>{item.title}</bdi> · {noteKind(item.reference!)}
            <p dir="auto" className="text-muted-foreground">
              {item.source}
            </p>
            <NoteIdentity note={item.reference!} />
          </li>
        ))}
      </ul>
      {peers.length > 6 && (
        <div className="flex flex-wrap gap-2">
          {start > 0 && (
            <Button type="button" variant="outline" className={knowledgeControl} onClick={() => page(start - 6)}>
              {m.knowledge_backlinks_previous()}
            </Button>
          )}
          {start + 6 < peers.length && (
            <Button type="button" variant="outline" className={knowledgeControl} onClick={() => page(start + 6)}>
              {m.knowledge_navigation_more()}
            </Button>
          )}
        </div>
      )}
    </KnowledgeDetails>
  );
}

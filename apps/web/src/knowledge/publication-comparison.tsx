import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { compareVisibleBlocks } from './public-comparison';
import { readKnowledgeDocument, type KnowledgePublicDocument } from './public-read';
import type { KnowledgePublicationIntent, KnowledgePublicationPreview } from './publication';
import type { KnowledgePublicationOperations } from './publication-panel';
import { PublicationReferences } from './publication-references';
import { PublicationSubjects } from './publication-subjects';
import { knowledgeControl, KnowledgeDetails } from './workspace';

type Candidate = KnowledgePublicationPreview['document'];
type Failure = 'retired' | 'signed-out' | 'denied' | 'changed' | 'unavailable';

export function PublicationComparison({
  review,
  revision,
  notebookId,
  locale,
  readPublic,
  preview,
  onFailure,
  onClose,
}: {
  review: { intent: KnowledgePublicationIntent; document: Candidate };
  revision: string;
  notebookId: string;
  locale: string;
  readPublic: KnowledgePublicationOperations['readPublic'];
  preview: NonNullable<KnowledgePublicationOperations['preview']>;
  onFailure: (reason: Failure) => void;
  onClose: (referenceId?: string) => void;
}) {
  const [live, setLive] = useState<KnowledgePublicDocument | null>(null);
  const fail = useEffectEvent(onFailure);
  useLayoutEffect(() => {
    let sequence = 0;
    const { documentId, binding, expectedHeadRevisionId, expectedPublicationId, previewSha256 } = review.intent;
    async function check() {
      const attempt = ++sequence;
      setLive(null);
      if (document.hidden) return;
      try {
        // Only an already witnessed public address crosses the anonymous read boundary.
        const data = { documentId, revisionId: null, locale };
        const result = await (readPublic ? readPublic(data) : readKnowledgeDocument({ data }));
        if (attempt !== sequence) return;
        if (result.state !== 'ready') return fail('unavailable');
        const current = result.document;
        if (
          current.documentId !== documentId ||
          current.publicationId !== expectedPublicationId ||
          current.revisionId !== revision
        )
          return fail('changed');

        // Re-admit this exact saved projection under the original owner session before showing either side.
        const saved = await preview(
          { notebookId, documentId, expectedHeadRevisionId, expectedPublicationId, revisionId: expectedHeadRevisionId },
          { viewer: binding.viewer, csrfToken: binding.csrfToken },
        );
        if (attempt !== sequence) return;
        if (saved.state !== 'ready')
          return fail(
            saved.state === 'not-found' || saved.deferObservation
              ? 'unavailable'
              : saved.state === 'conflict'
                ? 'changed'
                : saved.state,
          );
        const candidate = saved.preview.document;
        if (
          candidate.documentId !== documentId ||
          candidate.revisionId !== expectedHeadRevisionId ||
          candidate.sourceSha256 !== review.document.sourceSha256 ||
          saved.preview.previewSha256 !== previewSha256
        )
          return fail('changed');
        setLive(current);
      } catch {
        if (attempt === sequence) fail('unavailable');
      }
    }
    function clear() {
      sequence++;
      setLive(null);
    }
    void check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pagehide', clear);
    return () => {
      sequence++;
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pagehide', clear);
    };
  }, [review, revision, notebookId, locale, readPublic, preview]);

  if (!live) return <p role="status">{m.knowledge_publication_preview_loading({}, { locale: locale as never })}</p>;
  return <Changes live={live} candidate={review.document} locale={locale} onClose={onClose} />;
}

// Mark the span from the first edit to the last within this visible block.
// Include adjacent digits so removing the 1 from 12% still shows 2% on the other side.
function excerpt(text: string, other: string) {
  let start = 0;
  let end = text.length;
  let tail = other.length;
  while (start < end && text[start] === other[start]) start++;
  while (end > start && tail > start && text[end - 1] === other[tail - 1]) {
    end--;
    tail--;
  }
  const same = text === other;
  if (same) start = 0;
  if (start && /[\uDC00-\uDFFF]/u.test(text[start] ?? '')) start--;
  while (start && /[\d.,]/u.test(text[start - 1]!)) start--;
  while (end < text.length && /[\d.,%\uDC00-\uDFFF]/u.test(text[end]!)) end++;
  const slice = (from: number, to: number) => text.slice(from, to).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu, '');
  const middle = end - start > 220 ? slice(start, start + 110) + ' … ' + slice(end - 110, end) : text.slice(start, end);
  return {
    clipped: start > 65 || end - start > 220 || text.length - end > 65,
    before: start > 65 ? '… ' + slice(start - 65, start).replace(/^\S{1,16}\s/u, '') : text.slice(0, start),
    middle: same ? (
      middle
    ) : (
      <mark className="bg-accent font-semibold text-accent-foreground underline decoration-2 underline-offset-4">
        {middle}
      </mark>
    ),
    after: slice(end, end + 65) + (text.length - end > 65 ? ' …' : ''),
  };
}

function Changes({
  live,
  candidate,
  locale,
  onClose,
}: {
  live: KnowledgePublicDocument;
  candidate: Candidate;
  locale: string;
  onClose: (referenceId?: string) => void;
}) {
  const options = { locale: locale as never };
  const changes = useMemo(
    () => compareVisibleBlocks(live.body, candidate.body).filter((pair) => pair.difference),
    [live, candidate],
  );
  const [index, setIndex] = useState(0);
  const pair = changes[index];
  const tools = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    tools.current?.focus({ preventScroll: true });
    tools.current?.scrollIntoView({ block: 'start' });
  }, [index]);
  function move(to: number) {
    moved.current = true;
    setIndex(to);
  }
  const sides = [live, candidate];
  const subjects = sides.map((side) => [...new Set([side.subjectId, ...side.subjectIds])]);
  const labels = [m.knowledge_live_kind({}, options), m.knowledge_publication_review({}, options)];
  const actions = [m.package_project_removed({}, options), m.package_project_added({}, options)];
  const texts = [pair?.left, pair?.right].map((side) => side?.block.join(' … ') ?? '');
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <div className="grid min-w-0 gap-5 sm:grid-cols-2">
        {sides.map((side, i) => (
          <section key={i} className="min-w-0 space-y-2">
            <h4 className="text-sm text-muted-foreground">
              {labels[i]} ·{' '}
              <bdi className="font-mono text-xs">
                {shortenIdentifier(side.revisionId, [live.revisionId, candidate.revisionId])}
              </bdi>
            </h4>
            <p dir="auto" className="text-lg font-semibold leading-snug">
              {side.title}
            </p>
            <p className="text-sm">
              {m.knowledge_private_language({}, options)} <bdi className="font-medium">{side.language ?? '—'}</bdi> ·{' '}
              {m.knowledge_private_licence({}, options)} <bdi className="font-medium">{side.licence}</bdi>
            </p>
            <PublicationSubjects
              ids={subjects[i]!}
              locale={locale}
              comparison={{
                primary: side.subjectId,
                peers: subjects.flat(),
                other: subjects[1 - i]!,
                action: actions[i]!,
              }}
            />
          </section>
        ))}
      </div>
      <div
        ref={tools}
        tabIndex={-1}
        className="scroll-mt-4 space-y-2 border-t border-border pt-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div className="flex flex-wrap items-center gap-2">
          <strong role="status">
            {pair
              ? m.rwkbblocks_difference({ current: index + 1, total: changes.length }, options)
              : m.knowledge_public_compare_match({}, options)}
          </strong>
          {pair?.reordered && <span>{m.rwkbblocks_order({}, options)}</span>}
          {index > 0 && (
            <Button type="button" className={knowledgeControl} variant="outline" onClick={() => move(index - 1)}>
              {m.knowledge_public_compare_previous({}, options)}
            </Button>
          )}
          {index + 1 < changes.length && (
            <Button type="button" className={knowledgeControl} variant="outline" onClick={() => move(index + 1)}>
              {m.rwkbblocks_next({}, options)}
            </Button>
          )}
        </div>
        <p className="text-muted-foreground">{m.knowledge_series_comparison({}, options)}</p>
      </div>
      {pair && (
        <div key={pair.id} className="grid min-w-0 gap-5 sm:grid-cols-2">
          {[pair.left, pair.right].map((block, i) => {
            const text = texts[i]!;
            const part = excerpt(text, texts[1 - i]!);
            return (
              <div key={i} className="min-w-0 space-y-2">
                <p className="text-sm text-muted-foreground">
                  {labels[i]}{' '}
                  {block && (
                    <>
                      · {m.rwkbblocks_position({ position: block.position }, options)}{' '}
                      {(!pair.left || !pair.right) && <strong>{actions[i]}</strong>}
                    </>
                  )}
                </p>
                {block ? (
                  <>
                    <p dir="auto" className="whitespace-pre-wrap leading-relaxed">
                      {part.before}
                      {part.middle}
                      {part.after}
                    </p>
                    {part.clipped && (
                      <KnowledgeDetails label={m.disclosure_show_more({}, options)}>
                        <p
                          dir="auto"
                          tabIndex={0}
                          className="max-h-52 overflow-auto whitespace-pre-wrap leading-relaxed"
                        >
                          {text}
                        </p>
                      </KnowledgeDetails>
                    )}
                  </>
                ) : (
                  <p>{m.knowledge_series_absent_block({}, options)}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
      <PublicationReferences live={live} candidate={candidate} locale={locale} onReturn={onClose} />
      <Button type="button" variant="outline" className={knowledgeControl} onClick={() => onClose()}>
        {m.guide_close_compare({}, options)}
      </Button>
    </div>
  );
}

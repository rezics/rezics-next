import { exactSource, researchHref } from './research/evidence';
import { knowledgeVisitHref } from './discovery-visit';
import { PassagePreview } from './passage-preview';
import { focusPassage } from './scroll-to-passage';
import { PublicComparison } from './public-comparison';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
import { blockCitationOptions } from './block-citation-options';
import { knowledgeControl, knowledgeLink } from './workspace';
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { KnowledgeReferenceBody } from './reference-view';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { subjectHref } from '../subject/subject-href';
import {
  copyKnowledgeCitation,
  knowledgeExactHref,
  knowledgeLiveHref,
  type KnowledgeCitationClipboard,
  type KnowledgeCitationCopyResult,
  type KnowledgePublicDocument,
  type KnowledgeReadRequest,
  type KnowledgeReadState,
} from './public-read';

export type KnowledgeDocumentPageProps = {
  request: KnowledgeReadRequest;
  page: KnowledgeReadState;
  subjectReturn?: string | undefined;
  onRetry?: () => void;
  onRecheckReference?: ((referenceId: string) => void) | undefined;
  returnReference?: string | undefined;
  copyLocked?: boolean;
  onSourceLost?: () => void;
  retrying?: boolean;
  clipboard?: KnowledgeCitationClipboard | null;
  origin?: string;
  readComparison?: (request: KnowledgeReadRequest) => Promise<KnowledgeReadState>;
  noteAction?: (subjectId: string, citation: string) => ReactNode;
  transfer?: (document: KnowledgePublicDocument, onSourceLost: () => void) => ReactNode;
};

function publicationTime(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long', timeZone: 'UTC' }).format(
    new Date(value),
  );
}

function admittedDocument(request: KnowledgeReadRequest, page: KnowledgeReadState): KnowledgePublicDocument | null {
  if (page.state !== 'ready') return null;
  if (page.document.documentId !== request.documentId) return null;
  if (request.revisionId !== null && page.document.revisionId !== request.revisionId) return null;
  return page.document;
}

function citationUrl(origin: string | undefined, href: string): string {
  if (!origin) return href;
  try {
    return new URL(href, origin).href;
  } catch {
    return href;
  }
}

function controlClass(extra = '') {
  return `${knowledgeControl} ${extra}`.trim();
}

export function KnowledgeCitation({
  href,
  selection = false,
  block = false,
  subjectReturn,
  noteAction,
  origin,
  clipboard,
}: {
  href: string;
  selection?: boolean;
  block?: boolean;
  subjectReturn?: string | undefined;
  noteAction?: ((citation: string) => ReactNode) | undefined;
  origin?: string | undefined;
  clipboard?: KnowledgeCitationClipboard | null | undefined;
}) {
  const statusId = useId();
  const fieldId = useId();
  const attempt = useRef(0);
  const [result, setResult] = useState<KnowledgeCitationCopyResult | null>(null);
  const destination = citationUrl(origin, href);
  const label = selection
    ? m.research_link()
    : block
      ? m.knowledge_block_citation_link()
      : m.knowledge_citation_label();

  useLayoutEffect(() => {
    attempt.current += 1;
    setResult(null);
  }, [destination]);

  async function copy() {
    const current = ++attempt.current;
    setResult(null);
    let next: KnowledgeCitationCopyResult;
    try {
      next = await copyKnowledgeCitation(
        destination,
        clipboard === undefined && typeof navigator !== 'undefined' ? navigator.clipboard : clipboard,
      );
    } catch {
      // Some browsers deny access to the clipboard property itself.
      next = 'unavailable';
    }
    if (attempt.current === current) setResult(next);
  }

  return (
    <section className="min-w-0 space-y-3" aria-labelledby={statusId}>
      <div className="flex flex-wrap items-center gap-3">
        <a id={statusId} href={knowledgeVisitHref(href, subjectReturn)} className={knowledgeLink}>
          {label}
        </a>
        <Button type="button" variant="outline" className={controlClass()} onClick={() => void copy()}>
          {selection ? m.research_copy() : block ? m.knowledge_block_citation_copy() : m.knowledge_citation_copy()}
        </Button>
        {noteAction?.(href)}
      </div>
      {result === 'success' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {selection ? m.research_copied() : m.knowledge_citation_copied()}
        </p>
      ) : null}
      {result === 'denied' || result === 'unavailable' ? (
        <div className="min-w-0 space-y-2">
          <p role="status" className="text-sm text-muted-foreground">
            {result === 'denied' ? m.knowledge_citation_copy_denied() : m.knowledge_citation_copy_unavailable()}
          </p>
          <label htmlFor={fieldId} className="block text-sm">
            {label}
          </label>
          <Input
            id={fieldId}
            type="text"
            dir="ltr"
            readOnly
            spellCheck={false}
            value={destination}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full min-w-0"
          />
        </div>
      ) : null}
    </section>
  );
}

function BlockCitation({
  region,
  subjectReturn,
  noteAction,
  document,
  locale,
  clipboard,
}: {
  region: RefObject<HTMLDivElement | null>;
  subjectReturn?: string | undefined;
  noteAction?: ((citation: string) => ReactNode) | undefined;
  document: KnowledgePublicDocument;
  locale: string;
  clipboard: KnowledgeCitationClipboard | null | undefined;
}) {
  const [options, setOptions] = useState<ReturnType<typeof blockCitationOptions> | null>(null);
  const [selected, setSelected] = useState('');
  const passage = options?.find((option) => option.id === selected);
  const blockId = passage?.id;
  return (
    <NativeDisclosure
      label={m.knowledge_block_citation_heading()}
      onToggle={(event) => {
        setSelected('');
        setOptions(event.currentTarget.open && region.current ? blockCitationOptions(region.current, document) : null);
      }}
    >
      {options?.length ? (
        <div className="min-w-0 space-y-3">
          <ChoiceField
            label={m.knowledge_block_citation_choose()}
            value={selected}
            onValueChange={setSelected}
            items={[
              { value: '', label: '—' },
              ...options.map(({ id, label }, index) => ({
                value: id,
                label: (
                  <bdi>
                    {index + 1}. {label}
                  </bdi>
                ),
              })),
            ]}
          />
          {passage && <PassagePreview text={passage.text} />}
          {blockId ? (
            <KnowledgeCitation
              key={blockId}
              subjectReturn={subjectReturn}
              noteAction={noteAction}
              block
              href={knowledgeExactHref(locale, document.documentId, document.revisionId, {
                sha256: document.sourceSha256,
                blockId,
                publicationId: document.publicationId,
              })}
              origin={window.location.origin}
              clipboard={clipboard}
            />
          ) : null}
        </div>
      ) : options ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_block_citation_empty()}
        </p>
      ) : null}
    </NativeDisclosure>
  );
}

/** Public Knowledge reader. Live and exact addresses stay distinct; null authorId is not an invented identity. */
export function KnowledgeDocumentPage({
  request,
  page,
  subjectReturn,
  onRetry,
  onRecheckReference,
  returnReference,
  copyLocked = false,
  onSourceLost,
  retrying = false,
  clipboard,
  origin,
  transfer,
  noteAction,
  readComparison,
}: KnowledgeDocumentPageProps) {
  const locale = getLocale();
  const exact = request.revisionId !== null;
  const [lostPage, setLostPage] = useState<KnowledgeReadState | null>(null);
  const loseSource = () => {
    setLostPage(page);
    onSourceLost?.();
  };
  const document = lostPage === page ? null : admittedDocument(request, page);
  const displayed: KnowledgeReadState =
    page.state === 'ready' && !document ? { state: 'unavailable', status: 502 } : page;
  const preparing = displayed.state === 'preparing' || retrying;
  const body = useRef<HTMLDivElement>(null);
  const blockId = request.citation?.blockId;
  const [inspecting, setInspecting] = useState(false);
  const [missingPassage, setMissingPassage] = useState(false);
  useLayoutEffect(() => {
    const region = body.current;
    setMissingPassage(false);
    if (!region || !document || preparing || region.ownerDocument.activeElement !== region.ownerDocument.body) return;
    if (returnReference !== undefined) {
      const row = [...region.querySelectorAll<HTMLElement>('[data-reference-id]')].find(
        (item) => item.dataset.referenceId === returnReference,
      );
      if (row) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'center' });
        return;
      }
    }
    if (blockId !== undefined) setMissingPassage(!focusPassage(region, blockId));
  }, [blockId, document, preparing, returnReference]);
  const subject = document && !subjectReturn ? subjectHref({ id: document.subjectId, label: '' }, locale) : null;
  const liveHref = knowledgeVisitHref(knowledgeLiveHref(locale, request.documentId), subjectReturn);
  const exactHref = document
    ? knowledgeExactHref(locale, document.documentId, document.revisionId, {
        sha256: document.sourceSha256,
        publicationId: document.publicationId,
        ...(blockId !== undefined ? { blockId } : {}),
      })
    : request.revisionId
      ? knowledgeExactHref(locale, request.documentId, request.revisionId)
      : liveHref;
  const research =
    document && onRecheckReference ? researchHref(locale, [exactSource(document, locale, blockId)]) : null;
  const cite = noteAction && document ? (href: string) => noteAction(document.subjectId, href) : undefined;
  const retry =
    (displayed.state === 'unavailable' ||
      displayed.state === 'denied' ||
      (displayed.state === 'not-found' && returnReference !== undefined)) &&
    onRetry ? (
      <Button type="button" className={controlClass()} disabled={retrying} onClick={onRetry}>
        {m.knowledge_retry()}
      </Button>
    ) : null;
  const currentOpen =
    exact && !request.citation && lostPage !== page ? (
      <a
        href={liveHref}
        className={buttonVariants({ variant: retry ? 'outline' : 'default', className: controlClass() })}
      >
        {m.knowledge_current_open()}
      </a>
    ) : null;

  return (
    <article
      className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-4 py-5 text-foreground [&_[data-block-id]:focus]:outline-2 [&_[data-block-id]:focus]:outline-ring [overflow-wrap:anywhere] sm:px-6 sm:py-8"
      aria-busy={preparing}
    >
      <header className="space-y-2 border-b border-border pb-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{exact ? m.knowledge_exact_kind() : m.knowledge_live_kind()}</span>
          {document && <time dateTime={document.publishedAt}>{publicationTime(document.publishedAt, locale)}</time>}
        </div>
        <PageHeading>{document?.title ?? m.knowledge_heading()}</PageHeading>
        <div className="flex flex-wrap items-center gap-3">
          {subject && (
            <a href={subject.href} className={knowledgeLink}>
              {m.knowledge_subject()}
            </a>
          )}
          {document && !preparing && blockId !== undefined && (
            <div>
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                onClick={() => setMissingPassage(!body.current || !focusPassage(body.current, blockId))}
              >
                {m.knowledge_reference_jump()}
              </Button>
              {missingPassage && <p role="status">{m.knowledge_reference_unavailable()}</p>}
            </div>
          )}
        </div>
      </header>
      {preparing ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_preparing()}
        </p>
      ) : null}
      {!preparing && displayed.state === 'not-found' ? (
        <div className="space-y-4">
          <p role="status">{m.knowledge_not_found()}</p>
          {retry ?? currentOpen}
        </div>
      ) : null}
      {!preparing && displayed.state === 'denied' ? (
        <div className="space-y-4">
          <p role="status">{m.knowledge_denied()}</p>
          <div className="flex flex-wrap items-center gap-3">
            {retry}
            {currentOpen}
          </div>
        </div>
      ) : null}
      {!preparing && displayed.state === 'unavailable' ? (
        <div className="space-y-4">
          <p role="alert">{m.knowledge_unavailable()}</p>
          <div className="flex flex-wrap items-center gap-3">
            {retry}
            {currentOpen}
          </div>
        </div>
      ) : null}
      {!preparing && document ? (
        <KnowledgeReferenceBody
          key={JSON.stringify([locale, document.documentId, document.revisionId, document.publicationId, blockId])}
          bodyRef={body}
          onRecheckReference={onRecheckReference}
          onInspecting={onRecheckReference && setInspecting}
          copyLocked={copyLocked}
          document={document.body}
          references={document.references}
          locale={locale}
          mediaSelection={{
            representation: 'public',
            documentId: document.documentId,
            revisionId: document.revisionId,
            sourceSha256: document.sourceSha256,
            publicationId: document.publicationId,
          }}
        >
          <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {document.language && (
              <span>
                <span className="sr-only">{m.knowledge_language()} </span>
                <bdi dir="ltr">{document.language}</bdi>
              </span>
            )}
            <span>
              <span className="sr-only">{m.knowledge_licence()} </span>
              <bdi>{document.licence}</bdi>
            </span>
          </div>
          {exact && readComparison && (
            <PublicComparison
              key={JSON.stringify([exactHref, document.sha256])}
              selected={document}
              subjectReturn={subjectReturn}
              locale={locale}
              blockId={blockId}
              read={(pinned) =>
                readComparison({
                  locale,
                  documentId: document.documentId,
                  revisionId: pinned ? document.revisionId : null,
                  ...(pinned
                    ? { citation: { sha256: document.sourceSha256, publicationId: document.publicationId } }
                    : {}),
                })
              }
              onSourceLost={loseSource}
            />
          )}
          <div className="min-w-0 border-t border-border pt-6">
            <KnowledgeCitation
              subjectReturn={subjectReturn}
              noteAction={cite}
              href={exactHref}
              origin={origin}
              clipboard={clipboard}
            />
            {research && (
              <a className={`${knowledgeLink} min-h-11`} href={research}>
                {m.research_compare()}
              </a>
            )}
            <BlockCitation
              key={JSON.stringify([exactHref, document.publicationId, document.sourceSha256, document.sha256])}
              region={body}
              subjectReturn={subjectReturn}
              noteAction={cite}
              document={document}
              locale={locale}
              clipboard={clipboard}
            />
          </div>
          {transfer && (
            <div className="contents" inert={inspecting}>
              {transfer(document, loseSource)}
            </div>
          )}
          {exact ? (
            <a href={liveHref} className={knowledgeLink}>
              {m.knowledge_current_open()}
            </a>
          ) : null}
        </KnowledgeReferenceBody>
      ) : null}
    </article>
  );
}

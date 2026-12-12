import { PublicComparison } from './public-comparison';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { blockCitationOptions } from './block-citation-options';
import { KnowledgeDetails, knowledgeControl, knowledgeLink } from './workspace';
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
  onRetry?: () => void;
  onSourceLost?: () => void;
  retrying?: boolean;
  clipboard?: KnowledgeCitationClipboard | null;
  origin?: string;
  readComparison?: (request: KnowledgeReadRequest) => Promise<KnowledgeReadState>;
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

function KnowledgeCitation({
  href,
  block = false,
  origin,
  clipboard,
}: {
  href: string;
  block?: boolean;
  origin?: string | undefined;
  clipboard?: KnowledgeCitationClipboard | null | undefined;
}) {
  const statusId = useId();
  const fieldId = useId();
  const attempt = useRef(0);
  const [result, setResult] = useState<KnowledgeCitationCopyResult | null>(null);
  const destination = citationUrl(origin, href);
  const label = block ? m.knowledge_block_citation_link() : m.knowledge_citation_label();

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
      <h2 id={statusId} className="text-sm font-medium text-foreground">
        {label}
      </h2>
      <a
        href={href}
        className="inline-flex max-w-full items-center rounded-sm text-sm underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <bdi dir="ltr">{destination}</bdi>
      </a>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" className={controlClass()} onClick={() => void copy()}>
          {block ? m.knowledge_block_citation_copy() : m.knowledge_citation_copy()}
        </Button>
      </div>
      {result === 'success' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_citation_copied()}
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
  document,
  locale,
  clipboard,
}: {
  region: RefObject<HTMLDivElement | null>;
  document: KnowledgePublicDocument;
  locale: string;
  clipboard: KnowledgeCitationClipboard | null | undefined;
}) {
  const selectId = useId();
  const [options, setOptions] = useState<ReturnType<typeof blockCitationOptions> | null>(null);
  const [selected, setSelected] = useState('');
  const blockId = options?.find((option) => option.id === selected)?.id;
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
          <label htmlFor={selectId} className="block text-sm font-medium">
            {m.knowledge_block_citation_choose()}
          </label>
          <NativeSelect
            id={selectId}
            className="w-full max-w-full [&_select]:min-h-11"
            value={selected}
            onChange={(event) => setSelected(event.currentTarget.value)}
          >
            <NativeSelectOption value="">—</NativeSelectOption>
            {options.map(({ id, label }, index) => (
              <NativeSelectOption key={id} value={id} dir="auto">
                {index + 1}. {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {blockId ? (
            <KnowledgeCitation
              key={blockId}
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
  onRetry,
  onSourceLost,
  retrying = false,
  clipboard,
  origin,
  transfer,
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
  useLayoutEffect(() => {
    const region = body.current;
    if (!region || !document || preparing || blockId === undefined) return;
    const target = region.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
    if (!target || region.ownerDocument.activeElement !== region.ownerDocument.body) return;
    const previousTabIndex = target.getAttribute('tabindex');
    target.tabIndex = -1;
    target.scrollIntoView?.({ block: 'center' });
    target.focus({ preventScroll: true });
    return () => {
      if (previousTabIndex === null) target.removeAttribute('tabindex');
      else target.setAttribute('tabindex', previousTabIndex);
    };
  }, [blockId, document, preparing]);
  const subject = document ? subjectHref({ id: document.subjectId, label: '' }, locale) : null;
  const liveHref = knowledgeLiveHref(locale, request.documentId);
  const exactHref = document
    ? knowledgeExactHref(locale, document.documentId, document.revisionId, {
        sha256: document.sourceSha256,
        publicationId: document.publicationId,
        ...(blockId !== undefined ? { blockId } : {}),
      })
    : request.revisionId
      ? knowledgeExactHref(locale, request.documentId, request.revisionId)
      : liveHref;
  const retry =
    (displayed.state === 'unavailable' || displayed.state === 'denied') && onRetry ? (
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
      className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-4 py-5 text-foreground [overflow-wrap:anywhere] sm:px-6 sm:py-8"
      aria-busy={preparing}
    >
      <header className="space-y-2 border-b border-border pb-5">
        <p className="text-sm font-medium text-muted-foreground">
          {exact ? m.knowledge_exact_kind() : m.knowledge_live_kind()}
        </p>
        <PageHeading>{document?.title ?? m.knowledge_heading()}</PageHeading>
        {document ? <p className="text-sm text-muted-foreground">{m.knowledge_unattributed()}</p> : null}
        {document ? (
          <p className="text-sm text-muted-foreground">
            <time dateTime={document.publishedAt}>{publicationTime(document.publishedAt, locale)}</time>
          </p>
        ) : null}
        {subject ? (
          <a href={subject.href} className={knowledgeLink}>
            {m.knowledge_subject()}
          </a>
        ) : null}
      </header>
      {preparing ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_preparing()}
        </p>
      ) : null}
      {!preparing && displayed.state === 'not-found' ? (
        <div className="space-y-4">
          <p role="status">{m.knowledge_not_found()}</p>
          {currentOpen ? <div className="flex flex-wrap items-center gap-3">{currentOpen}</div> : null}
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
        <>
          <div ref={body} className="min-w-0">
            <KnowledgeReferenceBody
              key={`${document.documentId}:${document.revisionId}`}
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
            />
          </div>
          <KnowledgeDetails label={m.knowledge_workspace_details()}>
            {document ? (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-medium text-foreground">{m.knowledge_published()}</dt>
                  <dd>
                    <time dateTime={document.publishedAt}>{publicationTime(document.publishedAt, locale)}</time>
                  </dd>
                </div>
                {document.language ? (
                  <div>
                    <dt className="font-medium text-foreground">{m.knowledge_language()}</dt>
                    <dd>
                      <bdi dir="ltr">{document.language}</bdi>
                    </dd>
                  </div>
                ) : null}
                <div className={document.language ? 'sm:col-span-2' : undefined}>
                  <dt className="font-medium text-foreground">{m.knowledge_licence()}</dt>
                  <dd>{document.licence}</dd>
                </div>
              </dl>
            ) : null}
          </KnowledgeDetails>
          {exact && readComparison && (
            <PublicComparison
              key={JSON.stringify([exactHref, document.sha256])}
              selected={document}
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
            <KnowledgeCitation href={exactHref} origin={origin} clipboard={clipboard} />
            <BlockCitation
              key={JSON.stringify([exactHref, document.publicationId, document.sourceSha256, document.sha256])}
              region={body}
              document={document}
              locale={locale}
              clipboard={clipboard}
            />
          </div>
          {transfer?.(document, loseSource)}
          {exact ? (
            <a href={liveHref} className={knowledgeLink}>
              {m.knowledge_current_open()}
            </a>
          ) : null}
        </>
      ) : null}
    </article>
  );
}

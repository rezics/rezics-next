import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, ArrowRight, ChevronRight, ListChecks } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import { markerCopy } from '../features/catalogue/cite/marker-copy';
import { m } from '../paraglide/messages.js';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { draftPage, draftResultPage, findDraftText, type DraftResults, type DraftReturn } from './manuscript-find';
import { startReview } from './manuscript-find-pass';
import { passCopy } from './manuscript-find-pass-copy';
import { findCopy } from './manuscript-find-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import { MarkerComparison, MarkerContext } from './manuscript-marker';

export function ManuscriptFind({
  binding,
  catalogueId,
  current,
  denied,
  resume,
  reference,
  close,
  open,
}: {
  binding: Pick<ManuscriptBinding, 'viewer' | 'locale'>;
  catalogueId: string;
  current: () => boolean;
  denied: () => void;
  resume: DraftReturn;
  reference?: { writingId: string | undefined; help: string };
  close: () => void;
  open: (selection: NonNullable<DraftReturn['selection']>, citation?: DraftReturn['citation']) => void;
}) {
  const { locale } = binding;
  const options = { locale };
  const copy = findCopy[locale];
  const pass = passCopy[locale];
  const [text, setText] = useState(resume.query);
  const [citation, setCitation] = useState(resume.citation);
  const [comparing, setComparing] = useState(false);
  const [reordered, setReordered] = useState(Boolean(resume.query && !resume.selection && !resume.pending));
  const [page, setPage] = useState(resume.pending ?? resume.selection?.results);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController>(null);
  const field = useRef<HTMLInputElement>(null);
  const compare = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<'compare' | 'marker'>(null);
  const context = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useLoadingFeedback(busy, 'activity');
  const inReference = !!reference;
  useLayoutEffect(() => {
    // A stale reference can remount this form after the author resumed typing.
    if (!comparing && (!inReference || document.activeElement === document.body)) {
      if (returnTo.current === 'marker') {
        // Keep the results in view without opening the phone keyboard.
        context.current?.focus({ preventScroll: true });
        context.current?.scrollIntoView({ block: 'start' });
      } else if (returnTo.current === 'compare') compare.current?.focus();
      else (selected.current ?? field.current)?.focus();
      returnTo.current = null;
    }
  }, [inReference, comparing]);
  useLayoutEffect(() => () => controller.current?.abort(), []);
  const query = text.trim();
  function cancel() {
    controller.current?.abort();
    setBusy(false);
  }
  async function run(results: DraftResults) {
    if (!current() || busy) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setReordered(false);
    setPage(results);
    if (page) {
      status.current?.focus({ preventScroll: true });
      status.current?.scrollIntoView({ block: 'nearest' });
    }
    await findDraftText(results, catalogueId, binding, request.signal, current, denied, setPage, reference);
    if (!request.signal.aborted && current()) setBusy(false);
  }
  const hits = page?.hits ?? [];
  const reviewing = page?.review;
  const peers = identityPeers(
    hits,
    (hit) => hit.item.documentId,
    (hit) => [hit.item.title],
  );
  const changed = page?.issue === 'changed' || reordered;
  if (comparing)
    return (
      <MarkerComparison
        locale={locale}
        citation={citation}
        back={() => {
          returnTo.current = 'compare';
          setComparing(false);
        }}
        choose={(item, same) => {
          if (!current()) return;
          returnTo.current = 'marker';
          setComparing(false);
          if (same && page && !changed) return;
          setCitation(item);
          setText(item.original.marker.text);
          void run(draftPage(item.original.marker.text));
        }}
      />
    );
  return (
    <section
      className={reference ? 'studio-stack studio-reference-find' : 'studio-stack border-t pt-3'}
      aria-label={copy.title}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className="studio-section-heading">
        {reference ? <strong>{copy.title}</strong> : <h2>{copy.title}</h2>}
        <ToolbarButton
          label={manuscriptCopy[locale].chapters}
          icon={<ArrowLeft className="rtl:rotate-180" />}
          onClick={close}
        />
      </div>
      {!citation && !reviewing && (!reference || !page) && (
        <p className="studio-help">{reference?.help ?? copy.help}</p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (query) void run(draftPage(query));
        }}
      >
        <ListToolbar
          label={copy.title}
          scopeClassName="grow basis-36"
          scope={
            <Input
              type="search"
              ref={field}
              autoComplete="off"
              spellCheck={false}
              aria-label={copy.prompt}
              placeholder={copy.prompt}
              maxLength={256}
              value={text}
              onChange={(event) => {
                cancel();
                setReordered(false);
                setCitation(undefined);
                setText(event.currentTarget.value);
                setPage(undefined);
              }}
            />
          }
          actions={
            busy ? (
              <Button
                key="cancel"
                type="button"
                variant="outline"
                onClick={() => {
                  cancel();
                  field.current?.focus();
                }}
              >
                {m.action_cancel({}, options)}
              </Button>
            ) : (
              <Button key="search" type="submit" disabled={!query}>
                {reviewing ? m.book_chapter_search_restart({}, options) : m.search_submit({}, options)}
              </Button>
            )
          }
        />
      </form>
      {!reference && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={compare}
            type="button"
            variant="outline"
            className="ui-control"
            disabled={busy}
            onClick={() => setComparing(true)}
          >
            <ArrowLeftRight aria-hidden />
            {markerCopy[locale].title}
          </Button>
          {citation && (
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              onClick={() => {
                cancel();
                setCitation(undefined);
                setReordered(false);
                setText('');
                setPage(undefined);
                field.current?.focus();
              }}
            >
              {m.creator_review_close_comparison({}, options)}
            </Button>
          )}
        </div>
      )}
      {citation && (
        <div ref={context} tabIndex={-1} className="min-w-0 scroll-mt-36 outline-none">
          <MarkerContext locale={locale} citation={citation} />
        </div>
      )}
      <p className="studio-help scroll-mt-24 empty:hidden" role="status" aria-busy={busy} ref={status} tabIndex={-1}>
        {changed
          ? copy.changed
          : page && (
              <>
                {copy.checked} · {page.checked.toLocaleString(locale)}
                {page.hits.length > 0 && (
                  <>
                    {' '}
                    · {m.search_results({}, options)} · {page.hits.length.toLocaleString(locale)}
                  </>
                )}
                {reviewing && (
                  <>
                    {' '}
                    · {pass.kept} {reviewing.kept.toLocaleString(locale)}
                  </>
                )}
                {busy
                  ? ' …'
                  : page.issue
                    ? ' · ' + copy.interrupted
                    : reviewing
                      ? !page.next && !page.hits.length
                        ? ' · ' + pass.end
                        : null
                      : !page.next
                        ? ' · ' +
                          (!page.hits.length && page.position === 1
                            ? m.search_no_results({}, options)
                            : citation
                              ? markerCopy[locale].match
                              : copy.done)
                        : null}
              </>
            )}
      </p>
      {page && !changed && (
        <>
          {!reference &&
            !busy &&
            hits.length > 0 &&
            (reviewing || hits.length > 1 || page.next) &&
            page.position === 1 && (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  ref={reviewing ? selected : undefined}
                  className="ui-control"
                  onClick={() => {
                    if (!current()) return;
                    const results = reviewing ? page : startReview(page);
                    open({ hit: results.hits[0]!, results }, citation);
                  }}
                >
                  <ListChecks />
                  {reviewing ? pass.resume : pass.start}
                </Button>
                <p className="studio-help min-w-0 flex-1 basis-64">{pass.help}</p>
              </div>
            )}
          <ol className={reference ? 'min-h-0 overflow-y-auto overscroll-contain empty:hidden' : 'min-w-0'}>
            {hits.map((hit, index) => {
              const { item, passage } = hit;
              const focused = reviewing ? index === 0 : hit === resume.selection?.hit;
              const first = item.documentId !== hits[index - 1]?.item.documentId;
              const identifiers = peers.get(item.documentId);
              const identity =
                reviewing || reference || identifiers ? shortenIdentifier(item.documentId, identifiers) : null;
              const excerpt = (
                <bdi className="min-w-0 text-base font-normal wrap-anywhere">
                  {passage.before}
                  <mark className="rounded-xs bg-primary/15 font-semibold text-foreground">{passage.text}</mark>
                  {passage.after}
                </bdi>
              );
              return (
                <li className={first ? 'border-t pt-3' : undefined} key={item.documentId + '-' + passage.from}>
                  {first && (
                    <div
                      aria-hidden={!reviewing}
                      className="flex flex-wrap items-baseline gap-x-2 px-2 text-sm wrap-anywhere"
                    >
                      <bdi className="font-semibold">{item.title}</bdi>
                      {identity && <bdi className="font-mono text-xs text-muted-foreground">{identity}</bdi>}
                    </div>
                  )}
                  {reviewing && index > 0 ? (
                    <div className="px-2 py-2">{excerpt}</div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      ref={focused && !reviewing ? selected : undefined}
                      className="h-auto min-h-11 w-full justify-between gap-2 px-2 py-2 text-start whitespace-normal aria-current:bg-muted"
                      aria-current={focused || undefined}
                      onClick={() => {
                        if (!current()) return;
                        cancel();
                        open({ hit, results: page }, citation);
                      }}
                    >
                      <span className="sr-only">
                        {item.title} · {identity}
                      </span>
                      {excerpt}
                      <ChevronRight aria-hidden className="shrink-0 rtl:rotate-180" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
          {!busy && (
            <div className="studio-action-row">
              {!reviewing && (
                <VisitedPageNavigation
                  section={copy.title}
                  current={page.position > 1 ? String(page.position) : undefined}
                  trail={{
                    page: page.position,
                    prior: page.previous.map((_, index) => {
                      const position = page.position - page.previous.length + index;
                      return position === 1 ? undefined : String(position);
                    }),
                  }}
                  offered={page.next && hits.length && !page.issue ? String(page.position + 1) : undefined}
                  onSelect={(target) => {
                    const destination = draftResultPage(page, Number(target ?? 1));
                    if (destination) void run(destination);
                  }}
                />
              )}
              {page.next && (!hits.length || (!reviewing && page.issue)) && (
                <Button
                  type="button"
                  variant="outline"
                  ref={reviewing && !hits.length ? selected : undefined}
                  onClick={() => {
                    if (!page.next) return;
                    void run({ ...page, issue: undefined });
                  }}
                >
                  {page.issue ? m.search_facet_retry({}, options) : copy.more}
                  <ArrowRight aria-hidden className="rtl:rotate-180" />
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

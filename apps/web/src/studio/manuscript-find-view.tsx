import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import { m } from '../paraglide/messages.js';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { draftPage, findDraftText, type DraftResults, type DraftReturn } from './manuscript-find';
import { findCopy } from './manuscript-find-copy';
import { manuscriptCopy } from './manuscript-editor-copy';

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
  open: (selection: NonNullable<DraftReturn['selection']>) => void;
}) {
  const { locale } = binding;
  const options = { locale };
  const copy = findCopy[locale];
  const [text, setText] = useState(resume.query);
  const [reordered, setReordered] = useState(Boolean(resume.query && !resume.selection));
  const [page, setPage] = useState(resume.selection?.results);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController>(null);
  const field = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useLoadingFeedback(busy, 'activity');
  const inReference = !!reference;
  useLayoutEffect(() => {
    // A stale reference can remount this form after the author resumed typing.
    if (!inReference || document.activeElement === document.body) (selected.current ?? field.current)?.focus();
    return () => controller.current?.abort();
  }, [inReference]);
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
    await findDraftText(results, catalogueId, binding, request.signal, current, denied, setPage, reference?.writingId);
    if (!request.signal.aborted && current()) setBusy(false);
  }
  const hits = page?.hits ?? [];
  const peers = identityPeers(
    hits,
    (hit) => hit.item.documentId,
    (hit) => [hit.item.title],
  );
  const changed = page?.issue === 'changed' || reordered;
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
      {(!reference || !page) && <p className="studio-help">{reference?.help ?? copy.help}</p>}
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
                {m.search_submit({}, options)}
              </Button>
            )
          }
        />
      </form>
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
                {busy
                  ? ' …'
                  : page.issue
                    ? ' · ' + copy.interrupted
                    : !page.next
                      ? ' · ' +
                        (!page.hits.length && !page.previous.length ? m.search_no_results({}, options) : copy.done)
                      : null}
              </>
            )}
      </p>
      {page && !changed && (
        <>
          <ol className={reference ? 'min-h-0 overflow-y-auto overscroll-contain empty:hidden' : 'min-w-0'}>
            {hits.map((hit, index) => {
              const { item, passage } = hit;
              const focused = hit === resume.selection?.hit;
              const first = item.documentId !== hits[index - 1]?.item.documentId;
              const identifiers = peers.get(item.documentId);
              const identity = reference || identifiers ? shortenIdentifier(item.documentId, identifiers) : null;
              return (
                <li className={first ? 'border-t pt-3' : undefined} key={item.documentId + '-' + passage.from}>
                  {first && (
                    <div aria-hidden className="flex flex-wrap items-baseline gap-x-2 px-2 text-sm wrap-anywhere">
                      <bdi className="font-semibold">{item.title}</bdi>
                      {identity && <bdi className="font-mono text-xs text-muted-foreground">{identity}</bdi>}
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    ref={focused ? selected : undefined}
                    className="h-auto min-h-11 w-full justify-between gap-2 px-2 py-2 text-start whitespace-normal aria-current:bg-muted"
                    aria-current={focused || undefined}
                    onClick={() => {
                      if (!current()) return;
                      cancel();
                      open({ hit, results: page });
                    }}
                  >
                    <span className="sr-only">
                      {item.title} · {identity}
                    </span>
                    <bdi className="min-w-0 text-base font-normal wrap-anywhere">
                      {passage.before}
                      <mark className="rounded-xs bg-primary/15 font-semibold text-foreground">{passage.text}</mark>
                      {passage.after}
                    </bdi>
                    <ChevronRight aria-hidden className="shrink-0 rtl:rotate-180" />
                  </Button>
                </li>
              );
            })}
          </ol>
          {!busy && (
            <div className="studio-action-row">
              {page.previous.length > 0 && (
                <ToolbarButton
                  label={m.search_window_previous({}, options)}
                  icon={<ArrowLeft className="rtl:rotate-180" />}
                  onClick={() => void run(draftPage(page.query, page.previous.slice(0, -1), page.previous.at(-1)))}
                />
              )}
              {page.next && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (!page.next) return;
                    if (page.issue || !page.hits.length) void run({ ...page, issue: undefined });
                    else void run(draftPage(page.query, [...page.previous, page.origin].slice(-8), page.next));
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

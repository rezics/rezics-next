import type { Conversation } from '@rezics/document/conversation';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronRight, FileUp, LockKeyhole, Search } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { ArchivePage, ArchiveRequest, ArchiveResult } from './archive.worker';
import { field, help, row } from './common';
import { CheckField } from './fields';
import { archiveReader } from './import-read';
import { ImportReview, ImportWarnings, importDeparture } from './import-review';

type Item = Extract<ArchiveResult, { kind: 'item' }>;
type ImportProps =
  | { start: (conversation: Conversation, warning: boolean) => void; visitor?: never }
  | { visitor: { onActive: (active: boolean) => void; resume: ReactNode }; start?: never };
const pasteLimit = 8 * 1024 * 1024;

export function ImportForm({ start, visitor }: ImportProps) {
  const [reader] = useState(archiveReader);
  const [mounted, setMounted] = useState(false);
  const [text, paste] = useState('');
  const [perplexity, attribute] = useState(false);
  const [files, retain] = useState<File[]>([]);
  const [problem, report] = useState<'invalid' | 'failed' | 'stopped'>();
  const [warnings, warn] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [page, show] = useState<ArchivePage>();
  const [chosen, choose] = useState<Item>();
  const anchor = useRef<HTMLDivElement>(null);
  const returning = useRef<number | 'paste' | 'file' | 'top' | null>(null);
  const reset = useCallback(() => {
    reader.stop();
    returning.current = 'file';
    paste('');
    attribute(false);
    retain([]);
    show(undefined);
    choose(undefined);
    report(undefined);
    warn([]);
    wait(false);
  }, [reader]);
  const active = !!text || !!page || !!chosen || busy;
  const { release, requestDiscard, requestNavigation } = useAuthoringDeparture(
    active,
    false,
    chosen ? 'review' : page ? 'archive' : busy ? 'loading' : text ? 'paste' : 'empty',
    reset,
    start ? reader.stop : reset,
    undefined,
    importDeparture(),
  );

  useEffect(() => {
    setMounted(true);
    return reader.stop;
  }, [reader]);
  const onActive = visitor?.onActive;
  useLayoutEffect(() => {
    onActive?.(active);
  }, [active, onActive]);
  useLayoutEffect(() => {
    if (!onActive) return;
    // The browser can freeze the entire document, including a worker and its archive.
    const retire = (event: PageTransitionEvent) => {
      if (event.persisted) flushSync(reset);
    };
    window.addEventListener('pagehide', retire);
    return () => {
      window.removeEventListener('pagehide', retire);
      onActive(false);
    };
  }, [reset, onActive]);
  useLayoutEffect(() => {
    if (!onActive || !active) return;
    // Account links leave the document outside the router. Ask before releasing
    // the review, preserving normal open-in-new-tab and download behavior.
    const signIn = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      if (link.origin !== window.location.origin || link.pathname !== '/auth/sign-in') return;
      const href = link.href;
      event.preventDefault();
      requestNavigation(() => window.location.assign(href));
    };
    document.addEventListener('click', signIn, true);
    return () => document.removeEventListener('click', signIn, true);
  }, [active, onActive, requestNavigation]);
  useLayoutEffect(() => {
    const target = returning.current;
    if (target === null || !anchor.current) return;
    returning.current = null;
    const selector =
      typeof target === 'number'
        ? '[data-entry="' + target + '"]'
        : target === 'paste'
          ? 'textarea'
          : target === 'file'
            ? 'input[type=file]'
            : '[data-import-status]';
    const element = anchor.current.querySelector<HTMLElement>(selector) ?? anchor.current;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: typeof target === 'number' ? 'center' : 'start' });
  }, [page, chosen, busy, problem, text]);

  function back() {
    if (page) returning.current = chosen!.index;
    else {
      reader.stop();
      returning.current = text ? 'paste' : 'file';
      warn([]);
      retain([]);
    }
    choose(undefined);
  }
  function run(request: ArchiveRequest) {
    if (busy) return;
    wait(true);
    report(undefined);
    reader.read(request, (result) => {
      wait(false);
      returning.current = 'top';
      if (result.kind === 'failed' || result.kind === 'preview') {
        reader.stop();
        show(undefined);
        report('failed');
        return;
      }
      warn(result.warnings);
      if (result.kind === 'item') {
        if (request.kind === 'read') reader.stop();
        choose(result);
      } else if (request.kind === 'read' && !result.page.total) {
        reader.stop();
        report('invalid');
      } else show(result.page);
    });
  }
  function invalidSource() {
    clearProblem();
    returning.current = 'top';
    report('invalid');
  }
  function load(next: File[]) {
    reader.stop();
    retain(next);
    warn([]);
    run({ kind: 'read', files: next, options: { provider: perplexity ? 'perplexity' : 'auto' } });
  }
  function clearProblem() {
    retain([]);
    warn([]);
    report(undefined);
  }
  function cancel() {
    reader.stop();
    wait(false);
    show(undefined);
    returning.current = 'top';
    report('stopped');
  }
  return (
    <div
      ref={anchor}
      tabIndex={-1}
      spellCheck={false}
      className="grid min-w-0 scroll-mt-24 gap-4 wrap-anywhere outline-none"
    >
      {chosen ? (
        <ImportReview
          item={chosen.item}
          index={page ? chosen.index : undefined}
          warnings={warnings}
          back={back}
          action={
            start
              ? {
                  start(copy, warning) {
                    release();
                    reader.stop();
                    start(copy, warning);
                  },
                }
              : { clear: () => requestDiscard(reset), resume: visitor.resume }
          }
        />
      ) : page ? (
        <ArchiveList
          page={page}
          warnings={warnings}
          disabled={busy}
          clear={busy ? cancel : () => requestDiscard(reset)}
          read={run}
        />
      ) : busy ? (
        <div className={row}>
          <p role="status">{m.conversation_import_reading()}</p>
          <Button type="button" variant="outline" onClick={cancel}>
            {m.action_cancel()}
          </Button>
        </div>
      ) : (
        <FormSection>
          <p className="flex items-start gap-2 text-sm leading-relaxed">
            <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {start ? m.conversation_import_help() : m.conversation_visitor_help()}
              {!start && <span className={'mt-1 block ' + help}>{m.conversation_visitor_leave()}</span>}
            </span>
          </p>
          {problem && (
            <div
              data-import-status
              tabIndex={-1}
              className="grid scroll-mt-24 gap-2 border-s-2 border-primary ps-3 text-sm"
            >
              <p role="alert">
                {problem === 'invalid'
                  ? m.conversation_import_invalid()
                  : problem === 'stopped'
                    ? m.conversation_import_stopped()
                    : m.conversation_import_failed()}
              </p>
              {problem === 'invalid' ? <p className={help}>{m.conversation_import_limits()}</p> : null}
              <ImportWarnings warnings={warnings} />
              {!!files.length && (
                <div className={row}>
                  <Button type="button" variant="outline" onClick={() => load(files)}>
                    {m.knowledge_retry()}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => requestDiscard(reset)}>
                    {m.conversation_import_clear()}
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="grid min-w-0 gap-2">
            <label className={field}>
              {m.conversation_file()}
              <Input
                type="file"
                className="h-auto min-h-11 scroll-mt-24 py-2"
                multiple
                disabled={!!text}
                data-rezics-import={
                  start && mounted && !text && !perplexity && !files.length && !problem ? 'ready' : undefined
                }
                accept={perplexity ? '.md,.markdown,.txt' : '.zip,.html,.htm,.json,.jsonl,.md,.markdown,.txt'}
                onChange={(event) => {
                  const picked = event.currentTarget.files;
                  if (picked?.length) {
                    if (picked.length > 128) invalidSource();
                    else load(Array.from(picked));
                  }
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <p className={help}>
              {perplexity ? 'Markdown · TXT' : 'ZIP · JSON · JSONL · Gemini HTML · Markdown · TXT'}
            </p>
            <NativeDisclosure label={m.conversation_import_formats()}>
              <p className={help}>{m.conversation_import_examples()}</p>
              {problem !== 'invalid' && <p className={help}>{m.conversation_import_limits()}</p>}
              <CheckField
                label={m.conversation_import_perplexity()}
                value={perplexity}
                change={(flag) => {
                  clearProblem();
                  attribute(flag);
                }}
              />
            </NativeDisclosure>
          </div>
          <label className={field}>
            {perplexity ? 'Perplexity · Markdown' : m.conversation_paste()}
            <Textarea
              rows={6}
              className="max-h-64 min-h-36 scroll-mt-24 overflow-auto font-mono"
              spellCheck={false}
              autoComplete="off"
              value={text}
              onPaste={(event) => {
                const input = event.currentTarget;
                const remaining = input.value.length - (input.selectionEnd - input.selectionStart);
                if (remaining + event.clipboardData.getData('text/plain').length > pasteLimit) {
                  event.preventDefault();
                  invalidSource();
                }
              }}
              onChange={(event) => {
                if (event.currentTarget.value.length > pasteLimit) return invalidSource();
                clearProblem();
                paste(event.currentTarget.value);
              }}
              placeholder={
                perplexity ? '# Perplexity\n…' : '# ' + m.thread_title_label() + '\n\n## User\n…\n\n## Assistant\n…'
              }
            />
          </label>
          <FormActions>
            <Button
              type="button"
              disabled={!text.trim()}
              onClick={() => {
                const file = new File([text], 'conversation.txt', { type: 'text/plain' });
                if (file.size > pasteLimit) return invalidSource();
                load([file]);
              }}
            >
              <FileUp aria-hidden />
              {visitor ? m.conversation_visitor_paste() : m.conversation_import()}
            </Button>
            {(!!text || !!problem) && !files.length && (
              <Button variant="outline" type="button" onClick={() => requestDiscard(reset)}>
                {m.conversation_import_clear()}
              </Button>
            )}
          </FormActions>
        </FormSection>
      )}
    </div>
  );
}

function ArchiveList({
  page,
  warnings,
  disabled,
  read,
  clear,
}: {
  page: ArchivePage;
  warnings: string[];
  disabled: boolean;
  read: (request: ArchiveRequest) => void;
  clear: () => void;
}) {
  const [query, search] = useState(page.query);
  const title = m.conversation_import_choose();
  return (
    <FormSection>
      <header className={row + ' justify-between'}>
        <h2 data-import-status tabIndex={-1} className="scroll-mt-24 text-base font-semibold outline-none sm:text-lg">
          {title} · {page.total}
        </h2>
        <Button type="button" variant="ghost" onClick={clear}>
          {disabled ? m.action_cancel() : m.conversation_import_clear()}
        </Button>
      </header>
      <ImportWarnings warnings={warnings} />
      <form
        className="flex min-w-0 items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          read({ kind: 'page', query, page: 1 });
        }}
      >
        <label className={field + ' grow'}>
          {m.conversation_import_find()}
          <Input
            type="search"
            disabled={disabled}
            autoComplete="off"
            maxLength={512}
            value={query}
            onChange={(event) => search(event.currentTarget.value)}
          />
        </label>
        <Button type="submit" disabled={disabled} aria-label={m.search_submit()}>
          <Search aria-hidden />
        </Button>
      </form>
      {page.query && (
        <div className={row}>
          <bdi className="text-sm">{page.query}</bdi>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => {
              search('');
              read({ kind: 'page', query: '', page: 1 });
            }}
          >
            {m.header_search_clear()}
          </Button>
        </div>
      )}
      {!page.total && <p role="status">{m.search_no_results()}</p>}
      <ol className="min-w-0 divide-y">
        {page.rows.map(({ index, title, source, count, excerpt, date }) => (
          <li key={index}>
            <Button
              type="button"
              variant="ghost"
              data-entry={index}
              disabled={disabled}
              className="h-auto w-full justify-start gap-3 rounded-lg px-2 py-3 text-start whitespace-normal"
              onClick={() => read({ kind: 'open', index })}
            >
              <span className="self-start shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">
                #{index + 1}
              </span>
              <span className="grid min-w-0 grow gap-1">
                <bdi className="text-base font-semibold">{title}</bdi>
                {excerpt && <bdi className="font-normal">{excerpt}</bdi>}
                <span className={help + ' font-normal'}>
                  {source && (
                    <>
                      <bdi>{source}</bdi> ·{' '}
                    </>
                  )}
                  {m.conversation_count({ count: String(count) })}
                  {date && <time dateTime={date}> · {new Date(date).toLocaleDateString(getLocale())}</time>}
                </span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            </Button>
          </li>
        ))}
      </ol>
      <CataloguePageNavigation
        page={page.page}
        pages={page.pages}
        disabled={disabled}
        onPageChange={(number) => read({ kind: 'page', query: page.query, page: number })}
        labels={{
          navigation: title,
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
    </FormSection>
  );
}

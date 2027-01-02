import { Button } from '@rezics/ui/shadcn/button';
import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { hostedBookHref } from '../../books/reader/address';
import { readEditionSerial, type EditionSerial, type SerialChoice } from '../../books/reader/edition-serial-read';
import { contentsEstimate } from '../../books/reader/estimates';
import { sameOpeningEstimate } from '../../books/reader/estimate-comparison';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { useAdmittedPageTrail } from '../../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { amountOf, editCountStatement } from './book-counts';
import { catalogueReturnFocus } from './catalogue-return-focus';
import { useEditorLifetime } from './editor-lifetime';
import type { FactDraft } from './subject-facts';

type Selection = EditionSerial & { preview?: ReturnType<typeof identifierPreview> | undefined };
type Page = { items: SerialChoice[]; nextCursor: string | null; cursor: string | null };
type State =
  | { kind: 'closed' | 'loading' | 'failed' }
  | { kind: 'page'; page: Page }
  | { kind: 'inspect'; source: Selection };

export async function verifyEditionSerial(source: EditionSerial, expectedReader: string, locale: string) {
  const { catalogueId, edition, cursor } = source;
  const next = await readEditionSerial({
    data: { expectedReader, locale, edition, cursor, choice: { catalogueId, refresh: true } },
  });
  return (
    !!next &&
    'estimates' in next &&
    next.catalogueId === catalogueId &&
    next.edition === edition &&
    next.openingRevision === source.openingRevision &&
    next.title === source.title &&
    sameOpeningEstimate(source, { release: next.release, observation: next })
  );
}

function SerialLink({
  book,
  locale,
  preview,
}: {
  book: SerialChoice & { openingRevision?: string };
  locale: Locale;
  preview?: Selection['preview'];
}) {
  const { openingRevision } = book;
  return (
    <span className="min-w-0 wrap-anywhere">
      <a
        className="underline underline-offset-4"
        target="_blank"
        rel="noreferrer"
        href={hostedBookHref(book.catalogueId, locale, {
          view: 'opening',
          ...(openingRevision && { openingRevision }),
        })}
      >
        <bdi>{book.title}</bdi>
      </a>
      {preview && (
        <>
          {' '}
          <ResourceIdentifier locale={locale} value={book.catalogueId} preview={preview} />
        </>
      )}
    </span>
  );
}

export function SerialBasis({ source, locale }: { source: Selection; locale: Locale }) {
  const o = { locale };
  const at = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(source.observedAt);
  const count = contentsEstimate({ chapterCount: source.estimates.chapterCount }, locale);
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <SerialLink book={source} locale={locale} preview={source.preview} />
        <strong>{m.book_count_serial_readable({ count }, o)}</strong>
      </p>
      <p className="max-w-prose text-muted-foreground">{m.book_count_snapshot({ at }, o)}</p>
    </div>
  );
}

export function EditionChapterCheck({
  draft,
  edition,
  locale,
  change,
  allowed,
  outcome,
}: {
  draft: FactDraft;
  edition: string;
  locale: Locale;
  change: (next: FactDraft) => void;
  allowed: boolean;
  outcome: RefObject<HTMLDivElement | null>;
}) {
  const o = { locale };
  const lifetime = useEditorLifetime();
  const [state, set] = useState<State>({ kind: 'closed' });
  const pending = useRef<AbortController | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const { serial } = draft;
  const focus = useRef<ReturnType<typeof catalogueReturnFocus> | null>(null);
  function expectFocus() {
    focus.current?.cancel();
    focus.current = catalogueReturnFocus(document, lifetime.active);
  }
  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      focus.current?.cancel();
    },
    [],
  );
  useLayoutEffect(() => {
    if (state.kind === 'loading') return;
    const target = region.current?.querySelector<HTMLElement>('[data-serial-focus]');
    if (target) focus.current?.settle(target);
  }, [state, serial]);
  function close() {
    pending.current?.abort();
    expectFocus();
    set({ kind: 'closed' });
    if (serial)
      change(editCountStatement({ ...draft, serial: undefined }, { ...draft.statement, value: serial.manual }));
  }
  async function load(
    cursor: string | null,
    selected?: { book: SerialChoice; refresh: boolean; preview?: Selection['preview'] },
  ) {
    if (!allowed || !lifetime.live() || !lifetime.active()) return;
    close();
    const controller = new AbortController();
    pending.current = controller;
    set({ kind: 'loading' });
    const result = await readEditionSerial({
      data: {
        expectedReader: lifetime.reader,
        locale,
        edition,
        cursor,
        choice: selected ? { catalogueId: selected.book.catalogueId, refresh: selected.refresh } : null,
      },
      signal: controller.signal,
    }).catch(() => null);
    if (controller.signal.aborted || !lifetime.live() || !lifetime.active()) return;
    if (result && 'items' in result && !selected) set({ kind: 'page', page: { ...result, cursor } });
    else if (
      result &&
      'estimates' in result &&
      selected &&
      result.catalogueId === selected.book.catalogueId &&
      (selected.refresh ||
        (result.title === selected.book.title &&
          result.release === selected.book.release &&
          result.sourceRevisionId === selected.book.sourceRevisionId))
    ) {
      set({ kind: 'inspect', source: { ...result, preview: selected.preview } });
    } else set({ kind: 'failed' });
  }
  const page = state.kind === 'page' ? state.page : null;
  const trail = useAdmittedPageTrail(
    JSON.stringify([lifetime.reader, locale, edition]),
    page?.cursor ?? undefined,
    page?.nextCursor ?? null,
    page ? 'ready' : state.kind === 'loading' ? 'pending' : 'reset',
  );
  const peers =
    page &&
    identityPeers(
      page.items,
      (item) => item.catalogueId,
      (item) => [item.title],
    );
  const source: Selection | undefined = serial?.source ?? (state.kind === 'inspect' ? state.source : undefined);
  const manual = serial && amountOf({ value: serial.manual });
  const current = draft.baseline && amountOf(draft.baseline);
  const button = 'ui-control whitespace-normal';
  return (
    <div ref={region} className="min-w-0 space-y-2 text-sm [&_[data-serial-focus]]:scroll-my-48">
      {!serial && state.kind === 'closed' ? (
        <Button type="button" data-serial-focus variant="outline" className={button} onClick={() => load(null)}>
          {m.book_count_serial_check({}, o)}
        </Button>
      ) : (
        <>
          {state.kind === 'loading' && <p role="status">{m.candidate_loading({}, o)}</p>}
          {state.kind === 'failed' && (
            <p role="alert" data-serial-focus tabIndex={-1}>
              {m.book_count_serial_missing({}, o)}
            </p>
          )}
          {page && (
            <>
              <p className="font-medium" data-serial-focus tabIndex={-1}>
                {page.items.length ? m.book_reader_catalogues_heading({}, o) : m.book_count_serial_empty({}, o)}
              </p>
              <ul className="divide-y">
                {page.items.map((book) => {
                  const group = peers?.get(book.catalogueId);
                  const preview = group && identifierPreview(book.catalogueId, group);
                  return (
                    <li key={book.catalogueId} className="flex items-center justify-between gap-3 py-1">
                      <SerialLink book={book} locale={locale} preview={preview} />
                      <Button
                        type="button"
                        variant="outline"
                        className={button}
                        onClick={() => load(page.cursor, { book, refresh: false, preview })}
                      >
                        {m.book_count_serial_inspect({}, o)}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {source && allowed && !serial?.stale && (
            <div
              className="space-y-1 focus-visible:outline-offset-4 focus-visible:outline-ring"
              tabIndex={-1}
              data-serial-focus
            >
              <p className="text-muted-foreground">
                {m.facts_review_current({}, o)} · {current ?? m.facts_no_value({}, o)}
              </p>
              <SerialBasis source={source} locale={locale} />
            </div>
          )}
          {serial?.stale && (
            <div role="alert" tabIndex={-1} ref={draft.included ? outcome : undefined} className="scroll-my-48">
              {m.book_count_serial_stale({}, o)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {source && allowed && !serial && (
              <Button
                type="button"
                variant="outline"
                className={button}
                disabled={amountOf(draft.statement) === String(source.estimates.chapterCount)}
                onClick={() => {
                  const next = editCountStatement(draft, {
                    ...draft.statement,
                    value: { type: 'value', content: { amount: '+' + source.estimates.chapterCount, unit: '1' } },
                  });
                  expectFocus();
                  set({ kind: 'closed' });
                  change({ ...next, serial: { source, manual: draft.statement.value } });
                }}
              >
                {m.book_count_serial_use({ count: String(source.estimates.chapterCount) }, o)}
              </Button>
            )}
            {source && allowed && (
              <Button
                type="button"
                variant="outline"
                className={button}
                onClick={() => load(source.cursor, { book: source, refresh: true, preview: source.preview })}
              >
                {m.book_count_serial_refresh({}, o)}
              </Button>
            )}
            {page && (
              <VisitedPageNavigation
                section={m.book_reader_catalogues_heading({}, o)}
                locale={locale}
                current={page.cursor ?? undefined}
                offered={page.nextCursor}
                trail={trail}
                onSelect={(cursor) => void load(cursor ?? null)}
              />
            )}
            {state.kind === 'failed' && (
              <Button type="button" variant="outline" className={button} onClick={() => load(null)}>
                {m.book_reader_catalogues_first({}, o)}
              </Button>
            )}
            <Button type="button" variant="ghost" className={button} onClick={close}>
              {serial ? m.book_count_serial_restore({}, o) + (manual ? ' · ' + manual : '') : m.action_cancel({}, o)}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

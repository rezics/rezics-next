import { useMemo, useRef, useState, type RefObject } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { ShellPathLink } from '../shell/path-link';
import { manuscriptBookLink, manuscriptDraftLink } from './book-toc';
import { previewStudioExtension, StudioDraftPreview } from './draft-preview';
import { hostedBookDocument } from './hosted-contract';
import { ReaderChapter } from './hosted-release-reader-link-action';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import type { ManuscriptItem } from './manuscript-contract';
import { ManuscriptComparison } from './manuscript-editor-comparison';
import { manuscriptCopy } from './manuscript-editor-copy';
import { overviewCopy } from './manuscript-overview-copy';
import { chapter, type ComparisonRow, type ReleaseComparison } from './release-comparison';
import { comparisonCopy } from './release-comparison-copy';

type Entry = { row?: ComparisonRow; saved: ManuscriptItem | undefined };
type Position = { filter: 'all' | 'other' | 'different' | 'ready' | 'unknown'; query: string; page: number };
export const initialOverview: Position = { filter: 'all', query: '', page: 0 };
type Props = {
  audit: ReleaseComparison;
  status: 'ready' | 'busy' | 'failed' | 'changed' | 'denied';
  position: Position;
  setPosition: (position: Position) => void;
  heading: RefObject<HTMLHeadingElement | null>;
  restore: RefObject<HTMLButtonElement | null>;
  selected: string | undefined;
  scan: () => Promise<void>;
  review: (row: ComparisonRow) => void;
  run: (action: (signal: AbortSignal) => Promise<void>, done?: () => void) => Promise<void>;
  compare: () => void;
};

const pageSize = 10;
const control = 'ui-control min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere';
const link = 'studio-skip inline-flex min-h-11 items-center';
const field = 'min-h-11 min-w-0 rounded-md border bg-background px-3';

// Keep every occurrence, including repeats and release-only chapters. A document
// outside the visible primary targets may still be used as a translation.
function entries(audit: ReleaseComparison) {
  const list: Entry[] = [];
  const placed = new Set<string>();
  for (const row of audit.rows) {
    if (row.draft?.item.kind === 'part' && (!row.release || row.release.item.kind === 'part')) continue;
    if (!row.draft && row.release?.item.kind === 'part') continue;
    const released = chapter(row.release)?.target;
    const saved =
      !row.draft && released && 'documentId' in released ? audit.documents.rows.get(released.documentId) : row.saved;
    if (saved) placed.add(saved.documentId);
    list.push({ row, saved });
  }
  for (const saved of audit.documents.rows.values()) {
    if (!placed.has(saved.documentId)) list.push({ saved });
  }
  return list;
}

function matches({ row, saved }: Entry, q: string, locale: ReleaseComparison['locale']) {
  if (/^#\d+$/.test(q)) return [row?.draft, row?.release].some((p) => p && '#' + p.number === q);
  return (
    !q ||
    saved?.title.toLocaleLowerCase(locale).includes(q) ||
    [row?.draft, row?.release].some(
      (p) =>
        p &&
        (String(p.number) === q ||
          (p.item.availability === 'available' && p.item.title.toLocaleLowerCase(locale).includes(q))),
    )
  );
}

function includes({ row }: Entry, filter: Position['filter']) {
  switch (filter) {
    case 'all':
      return true;
    case 'other':
      return !row;
    case 'different':
      return row?.differences.includes('privateEdit');
    case 'ready':
      return row?.operation && !row.differences.includes('unknown');
    case 'unknown':
      return row?.differences.includes('unknown');
  }
}

export function ManuscriptOverview({
  audit,
  status,
  position,
  setPosition,
  heading,
  restore,
  selected,
  scan,
  review,
  run,
  compare,
}: Props) {
  const { locale, state, visit, complete } = audit;
  const options = { locale };
  const desk = overviewCopy(locale);
  const copy = comparisonCopy(locale);
  const count = (n: number) => n.toLocaleString(locale);
  const { filter, query, page } = position;
  const list = useMemo(() => (complete ? entries(audit) : []), [audit, complete]);
  const filters: Position['filter'][] = [
    'all',
    'other',
    'different',
    ...(state.publication ? ['ready' as const] : []),
    'unknown',
  ];
  const q = query.trim().toLocaleLowerCase(locale);
  const found = list.filter((entry) => includes(entry, filter) && matches(entry, q, locale));
  const results = useRef<HTMLParagraphElement>(null);
  const start = page * pageSize;
  const reader = visit.readerLink.snapshot();
  const book = localizeHref(visit.editorHref, options);
  const busy = status === 'busy';
  const blocked = status === 'denied' || status === 'changed';
  const [inspection, inspect] = useState<{ id: string } & Awaited<ReturnType<ReleaseComparison['inspectSave']>>>();
  function change(next: Partial<Position>) {
    inspect(undefined);
    setPosition({ ...position, page: 0, ...next });
    if (next.page !== undefined) requestAnimationFrame(() => results.current?.focus());
  }
  return (
    <section className="studio-stack" aria-label={desk.title}>
      <div className="studio-section-heading">
        <h2 tabIndex={-1} ref={heading} id="manuscript">
          {desk.title}
        </h2>
        <Button
          type="button"
          className={control}
          variant="outline"
          disabled={busy}
          onClick={() => void visit.refresh()}
        >
          {m.studio_point_refresh({}, options)}
        </Button>
      </div>
      {blocked ? (
        <p role="alert">{status === 'changed' ? copy.stale : m.studio_draft_point_ended({}, options)}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <ShellPathLink className={link} {...manuscriptBookLink(book + '&chapter=new')}>
              {manuscriptCopy[locale].newChapter}
            </ShellPathLink>
            <ShellPathLink className={link} {...manuscriptBookLink(book + '&points=1')}>
              {m.studio_draft_point_entry({}, options)}
            </ShellPathLink>
            <ShellPathLink className={link} {...manuscriptBookLink(book + '&prepare=1')}>
              {m.studio_book_prepare_release({}, options)}
            </ShellPathLink>
            {complete && state.publication && (
              <Button className={control} type="button" variant="outline" disabled={busy} onClick={compare}>
                {copy.compare}
              </Button>
            )}
          </div>
          {!state.publication && <p>{desk.noRelease}</p>}
          <p className="studio-help flex flex-wrap gap-x-4 tabular-nums">
            <span>
              {desk.outline} · {count(audit.draft.rows.size)}
            </span>
            {state.publication && (
              <span>
                {copy.release} · {count(audit.release.rows.size)}
              </span>
            )}
            <span>
              {copy.documents} · {count(audit.documents.rows.size)}
            </span>
          </p>
          {busy && <p role="status">{m.studio_draft_point_loading({}, options)}</p>}
          {status === 'failed' && (
            <p role="alert">{complete ? copy.unknown : copy[audit.reading] + ' · ' + copy.unknown}</p>
          )}
          {!complete ? (
            <>
              <p>{desk.partial}</p>
              <Button type="button" className={control + ' w-fit'} disabled={busy} onClick={() => void scan()}>
                {status === 'failed' ? m.studio_workspace_retry({}, options) : copy.more}
              </Button>
            </>
          ) : (
            <>
              {(audit.draft.rows.size > 0 || state.publication) && (
                <p className="studio-help">
                  {desk.scope} {state.publication && !reader ? copy.readerUnavailable : null}
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  aria-label={desk.title}
                  className={field}
                  value={filter}
                  disabled={busy}
                  onChange={(e) => change({ filter: e.target.value as Position['filter'] })}
                >
                  {filters.map((key) => (
                    <option key={key} value={key}>
                      {key === 'unknown' ? copy.unknown : desk[key]} (
                      {count(list.filter((entry) => includes(entry, key)).length)})
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  className={field}
                  placeholder={desk.find}
                  aria-label={desk.find}
                  value={query}
                  disabled={busy}
                  onChange={(e) => change({ query: e.target.value })}
                />
              </div>
              <p ref={results} tabIndex={-1} role="status" className="studio-help tabular-nums">
                {found.length
                  ? count(start + 1) +
                    '–' +
                    count(Math.min(start + pageSize, found.length)) +
                    ' / ' +
                    count(found.length)
                  : m.search_no_results({}, options)}
              </p>
              {found.slice(start, start + pageSize).some((entry) => !entry.row) && (
                <p className="studio-help">{desk.otherHelp}</p>
              )}
              <ol className="divide-y">
                {found.slice(start, start + pageSize).map(({ row, saved }) => {
                  const draft = row?.draft,
                    release = row?.release;
                  const left = chapter(draft),
                    right = chapter(release);
                  const item = (draft ?? release)?.item;
                  const name = item
                    ? item.availability === 'available'
                      ? item.title
                      : releaseSelectionCopy[locale].unavailable
                    : saved!.title;
                  const suffix = (
                    <span className="sr-only">
                      {' '}
                      · {name} {draft ? '#' + count(draft.number) : saved?.documentId}
                    </span>
                  );
                  const operation = row?.differences.includes('unknown') ? undefined : row?.operation;
                  const key = row?.id ?? 'other-' + saved!.documentId;
                  const inspecting = inspection?.id === key ? inspection : undefined;
                  const different = row?.differences.includes('privateEdit');
                  return (
                    <li className="grid min-w-0 gap-2 py-4 wrap-anywhere sm:grid-cols-[1fr_auto]" key={key}>
                      <div className="min-w-0">
                        <h3 className="font-semibold">
                          {draft && '#' + count(draft.number) + ' '}
                          <bdi>{name}</bdi>
                        </h3>
                        {release && (
                          <p className="studio-help">
                            {copy.release} #{count(release.number)}{' '}
                            {right && right.title !== name ? <bdi>{right.title}</bdi> : null}
                          </p>
                        )}
                        <p>
                          {row
                            ? row.differences.length
                              ? row.differences.map((d) => copy[d]).join(' · ')
                              : state.publication
                                ? desk.match
                                : desk.outline
                            : desk.other}
                        </p>
                        {row?.peer && <p className="studio-help">{copy.reuse.replace('{n}', count(row.peer))}</p>}
                        {saved && (
                          <div className="studio-help flex flex-wrap items-baseline gap-x-2">
                            <span>
                              {desk.saved}
                              {saved.title !== name && (
                                <>
                                  {' '}
                                  · <bdi>{saved.title}</bdi>
                                </>
                              )}
                            </span>
                            <time dateTime={saved.updatedAt}>
                              {new Date(saved.updatedAt).toLocaleString(locale, {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })}
                            </time>
                            <ResourceIdentifier
                              label={m.knowledge_private_document_id({}, options)}
                              value={saved.documentId}
                              locale={locale}
                            />
                          </div>
                        )}
                        <NativeDisclosure label={m.catalogue_technical_details({}, options)}>
                          <dl className="grid min-w-0 gap-2 text-sm">
                            {row && (
                              <IdentifierDetail
                                label={m.studio_draft_point_occurrence({}, options)}
                                value={row.id}
                                locale={locale}
                              />
                            )}
                            {saved && <IdentifierDetail label={desk.saved} value={saved.revisionId} locale={locale} />}
                            {left && (
                              <IdentifierDetail label={desk.outline} value={left.target.revisionId} locale={locale} />
                            )}
                            {right && (
                              <IdentifierDetail label={copy.release} value={right.target.revisionId} locale={locale} />
                            )}
                          </dl>
                        </NativeDisclosure>
                      </div>
                      <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-1 sm:max-w-xs sm:flex-col sm:items-end">
                        {saved && (
                          <ShellPathLink
                            className={link}
                            {...manuscriptDraftLink(
                              book,
                              saved.documentId,
                              left && row ? { occurrenceId: row.id, revisionId: state.owner.headRevisionId } : null,
                            )}
                          >
                            {copy.open}
                            {suffix}
                          </ShellPathLink>
                        )}
                        {saved && (different || !draft) && (
                          <Button
                            type="button"
                            variant="link"
                            className={control + ' px-0'}
                            disabled={busy}
                            aria-expanded={!!inspecting}
                            onClick={() => {
                              if (inspecting) return inspect(undefined);
                              void run(async (signal) => {
                                const pair = await audit.inspectSave(saved, signal, different ? row : undefined);
                                if (!signal.aborted && visit.isCurrent()) inspect({ id: key, ...pair });
                              });
                            }}
                          >
                            {inspecting
                              ? copy.close
                              : different
                                ? desk.compare
                                : m.studio_workspace_preview({}, options)}
                            {suffix}
                          </Button>
                        )}
                        {operation && row && (
                          <Button
                            type="button"
                            variant="outline"
                            className={control}
                            disabled={busy}
                            ref={selected === row.id ? restore : undefined}
                            onClick={() => review(row)}
                          >
                            {copy[operation]}
                            {suffix}
                          </Button>
                        )}
                        {reader && right && row && (
                          <ReaderChapter
                            address={reader}
                            locale={locale}
                            row
                            position={release?.number}
                            chapter={{
                              occurrenceId: row.id,
                              title: right.title,
                              document: hostedBookDocument(right.target),
                              ...(right.selectedLanguage ? { bodyLanguage: right.selectedLanguage } : {}),
                            }}
                          />
                        )}
                      </div>
                      {inspecting && (
                        <div className="sm:col-span-2">
                          {inspecting.source ? (
                            <ManuscriptComparison
                              source={inspecting.source}
                              head={inspecting.head}
                              locale={locale}
                              current={visit.isCurrent}
                              initiallyOpen
                            />
                          ) : (
                            <StudioDraftPreview
                              heading="h3"
                              locale={locale}
                              title={inspecting.head.title}
                              unsaved={false}
                            >
                              <DocumentBody
                                document={inspecting.head.body}
                                renderExtension={previewStudioExtension}
                                locale={locale}
                                visitKey={inspecting.head.revisionId}
                              />
                            </StudioDraftPreview>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {found.length > pageSize && (
                <div className="studio-action-row">
                  <Button
                    type="button"
                    className={control}
                    variant="outline"
                    disabled={busy || !page}
                    onClick={() => change({ page: page - 1 })}
                  >
                    {m.search_window_previous({}, options)}
                  </Button>
                  <Button
                    type="button"
                    className={control}
                    variant="outline"
                    disabled={busy || start + pageSize >= found.length}
                    onClick={() => change({ page: page + 1 })}
                  >
                    {m.search_window_next({}, options)}
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

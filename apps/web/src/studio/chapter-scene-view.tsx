import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { prepareScene, sceneIndex, type SceneRange } from './chapter-scene';
import { sceneCopy } from './chapter-scene-copy';
import type { ManuscriptItem } from './manuscript-contract';
import { validManuscriptTitle, type ManuscriptEditorVisit } from './manuscript-editor-visit';
import { intakeCopy } from './manuscript-intake-copy';
import { returnCopy } from './manuscript-return-copy';

export type SceneHost = {
  visit: ManuscriptEditorVisit;
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  applied: (receipt: NonNullable<ReturnType<ManuscriptEditorVisit['startFromFile']>>) => void;
};
export type SceneRequest = { item: ManuscriptItem; trigger: HTMLButtonElement; state: SceneHost['state'] };
type Props = { host: SceneHost; request: SceneRequest; locale: Locale; close: (refresh: boolean) => void };

export function SceneDialog(props: Props) {
  const { locale, request, close } = props;
  const refresh = useRef(false);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next) close(refresh.current);
      }}
      title={sceneCopy[locale].entry}
      description={sceneCopy[locale].help}
      closeLabel={m.editor_workbench_close({}, { locale })}
      finalFocus={() => (request.trigger.isConnected ? request.trigger : false)}
      className="sm:max-w-2xl"
    >
      <Review
        {...props}
        invalidate={() => {
          refresh.current = true;
        }}
      />
    </ResponsiveDialog>
  );
}

function Review({ host, request, locale, close, invalidate }: Props & { invalidate: () => void }) {
  const { item, state } = request;
  const { visit } = host;
  const [source, setSource] = useState<ReturnType<typeof sceneIndex>>();
  const [failure, setFailure] = useState<'changed' | 'unavailable'>();
  const [checking, setChecking] = useState(false);
  const pending = useRef<AbortController | null>(null);

  async function read(draft?: { body: DocumentSnapshot; title: string }) {
    if (pending.current || !visit.canStartScene(state)) return;
    const task = new AbortController();
    pending.current = task;
    setChecking(true);
    try {
      const result = await readWithin((signal) => visit.sceneSource(state, item, !!draft, signal), task.signal, 20_000);
      if (task.signal.aborted || !visit.canStartScene(state)) return;
      if (!result || result === 'changed') {
        setFailure(result ?? 'unavailable');
        invalidate();
        return;
      }
      if (!draft) {
        setSource(sceneIndex(result));
        return;
      }
      const receipt = visit.startFromFile(state, draft);
      if (receipt) host.applied(receipt);
    } catch {
      if (!task.signal.aborted) {
        setFailure('unavailable');
        invalidate();
      }
    } finally {
      if (pending.current === task) {
        pending.current = null;
        setChecking(false);
      }
    }
  }
  useLayoutEffect(() => {
    void read();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, []);
  return (
    <ScenePicker
      locale={locale}
      item={item}
      source={source}
      failure={failure}
      checking={checking}
      close={close}
      action={returnCopy[locale].apply}
      apply={(_, body, title) => void read({ body, title })}
      newChapter
    />
  );
}

export function ScenePicker({
  locale,
  item,
  source,
  failure,
  checking = false,
  close,
  newChapter = false,
  action,
  apply,
}: {
  locale: Locale;
  item: Pick<ManuscriptItem, 'title' | 'revisionId' | 'documentId'>;
  source: ReturnType<typeof sceneIndex> | undefined;
  failure?: 'changed' | 'unavailable' | undefined;
  checking?: boolean;
  close: (refresh: boolean) => void;
  newChapter?: boolean;
  action: string;
  apply: (range: SceneRange, proof: DocumentSnapshot, title: string) => void;
}) {
  const copy = sceneCopy[locale];
  const options = { locale };
  const [range, setRange] = useState<SceneRange>();
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(1);

  const focus = useRef<HTMLHeadingElement>(null);
  const rows = useMemo(() => {
    if (!source) return [];
    const needle = query.trim().normalize().toLocaleLowerCase(locale);
    const entries = all || !source.sections.length ? source.blocks : source.sections;
    return needle
      ? entries.filter((row) => row.label?.normalize().toLocaleLowerCase(locale).includes(needle))
      : entries;
  }, [source, query, locale, all]);
  const preview = useMemo(() => (source && range ? prepareScene(source, range) : undefined), [source, range]);
  const validTitle = !newChapter || (validManuscriptTitle(title) && title.isWellFormed() && !title.includes('\0'));
  const selecting = !range;
  useLayoutEffect(() => {
    focus.current?.focus();
  }, [selecting, failure, source]);
  const total = source?.blocks.length ?? 0;
  const index = (page - 1) * 5;

  const proof = typeof preview === 'object' ? preview : undefined;
  return (
    <div className="grid min-w-0 gap-2 text-sm wrap-anywhere sm:gap-3" data-private-writing>
      <div className="flex flex-wrap items-center gap-x-3">
        <h3 ref={focus} tabIndex={-1} className="font-semibold outline-none" dir="auto">
          {item.title}
        </h3>
        <ResourceIdentifier
          label={m.knowledge_private_document_id({}, options)}
          value={item.documentId}
          locale={locale}
        />
        <ResourceIdentifier label={m.studio_revision_id({}, options)} value={item.revisionId} locale={locale} />
      </div>
      {failure ? (
        <>
          <p role="alert">{failure === 'changed' ? copy.changed : m.studio_book_chapter_unavailable({}, options)}</p>
          <Button type="button" className="ui-control justify-self-end" onClick={() => close(true)}>
            {m.realm_shelf_restart({}, options)}
          </Button>
        </>
      ) : !source ? (
        <p role="status">{m.studio_workspace_reading_version({}, options)}</p>
      ) : !range ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              className="min-w-36 flex-1"
              aria-label={copy.search}
              placeholder={copy.search}
              autoComplete="off"
              maxLength={256}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
            {!!source.sections.length && (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                onClick={() => {
                  setAll(!all);
                  setPage(1);
                  setQuery('');
                }}
              >
                {all ? copy.sections : copy.blocks}
              </Button>
            )}
          </div>
          <ol className="divide-y">
            {rows.slice(index, index + 5).map((row) => (
              <li key={row.first}>
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 rounded-lg p-2 text-start"
                  onClick={() => {
                    setTitle(row.level && row.label && validManuscriptTitle(row.label) ? row.label : '');
                    setRange({ first: row.first, last: row.last });
                  }}
                >
                  <bdi className="truncate font-semibold">
                    {row.level ? 'H' + row.level + ' · ' : ''}
                    {row.label === null ? copy.blocked : row.label.slice(0, 256) || '—'}
                  </bdi>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {row.first === row.last ? row.first : row.first + '–' + row.last}
                  </span>
                  {row.last > row.first && (
                    <span className="col-span-full truncate font-normal text-muted-foreground">
                      {row.parent && (
                        <>
                          <bdi>{row.parent}</bdi> ·{' '}
                        </>
                      )}
                      <bdi>{source.blocks[row.first]?.label?.slice(0, 256) ?? copy.blocked}</bdi>
                    </span>
                  )}
                </Button>
              </li>
            ))}
          </ol>
          {!rows.length && <p role="status">{m.editor_workbench_no_matches({}, options)}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {copy.blocks} · 1–{total}
            </span>
            {scenePager(locale, page, Math.ceil(rows.length / 5), setPage)}
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>
              {copy.blocks} · 1–{total}
            </strong>
            <Button
              variant="outline"
              type="button"
              className="ui-control"
              disabled={checking}
              onClick={() => setRange(undefined)}
            >
              {intakeCopy[locale].back}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(['first', 'last'] as const).map((key) => (
              <label key={key} className="grid gap-1 font-medium">
                {copy[key]}
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={checking}
                  value={range[key] || ''}
                  maxLength={7}
                  aria-invalid={preview === 'range'}
                  onChange={(e) => {
                    if (/^\d*$/u.test(e.target.value)) {
                      setRange({ ...range, [key]: Number(e.target.value) });
                    }
                  }}
                />
              </label>
            ))}
          </div>
          {newChapter && (
            <label className="grid gap-1 font-medium">
              {m.studio_root_append_title({}, options)}
              <Input
                value={title}
                disabled={checking}
                autoComplete="off"
                maxLength={512}
                aria-invalid={!!title && !validTitle}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          )}
          {proof ? (
            <>
              <ScenePreview key={range.first + '-' + range.last} locale={locale} proof={proof} />
              {!validTitle && <p role="status">{copy.title}</p>}
            </>
          ) : (
            <p role="alert" className="text-destructive">
              {typeof preview === 'number'
                ? copy.unsupported.replace('{n}', String(preview))
                : preview === 'empty'
                  ? m.thread_portable_empty({}, options)
                  : preview === 'limit'
                    ? copy.limit
                    : copy.range}
            </p>
          )}
          <Button
            type="button"
            className="ui-control justify-self-end"
            disabled={!proof || !validTitle || checking}
            onClick={() => proof && validTitle && apply(range, proof, title.trim())}
          >
            {checking ? m.studio_workspace_loading({}, options) : action}
          </Button>
        </>
      )}
    </div>
  );
}

export function scenePager(locale: Locale, n: number, count: number, change: (n: number) => void) {
  const options = { locale };
  const copy = sceneCopy[locale];
  return (
    count > 1 && (
      <CataloguePageNavigation
        page={n}
        pages={count}
        onPageChange={change}
        labels={{
          navigation: copy.entry,
          previous: m.search_window_previous({}, options),
          next: m.search_window_next({}, options),
          page: (n) => m.library_window_number({ page: n }, options),
        }}
      />
    )
  );
}

export function ScenePreview({ locale, proof }: { locale: Locale; proof: DocumentSnapshot }) {
  const options = { locale };
  const [previewPage, setPreviewPage] = useState(1);
  const offset = (previewPage - 1) * 20;
  return (
    <>
      {scenePager(locale, previewPage, Math.ceil(proof.doc.content!.length / 20), setPreviewPage)}
      <div
        key={offset}
        role="region"
        aria-label={m.thread_portable_preview({}, options)}
        tabIndex={0}
        className="max-h-[25dvh] overflow-auto rounded-lg border p-3 text-base sm:max-h-[32dvh]"
      >
        <DocumentBody
          locale={locale}
          document={{ ...proof, doc: { ...proof.doc, content: proof.doc.content!.slice(offset, offset + 20) } }}
        />
      </div>
    </>
  );
}

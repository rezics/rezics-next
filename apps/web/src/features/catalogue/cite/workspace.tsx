import type { VideoReference } from '@rezics/document/snapshot';
import { savedPassage } from '../../../video/passage';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { FileInput, FolderOpen, GitCompareArrows, ListPlus } from 'lucide-react';
import { normalizeBookIsbn } from '../../../books/catalogue/isbn-intake';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { browserPublicOrigin } from '../../../shell/origin';
import { ProductHeading } from '../../../shell/page-heading';
import { productName } from '../../../shell/product-navigation';
import { useAuthoringDeparture } from '../../../threads/authoring-departure';
import type { Author } from './authors';
import { Bibliography, Output } from './bibliography';
import { ChapterOrder } from './chapter-order';
import { orderOf, remapChapters, type Chapter } from './chapters';
import { Editor, FinderField, type Draft, type ExportReturn } from './editor';
import type { Finder } from './find';
import { BookIntake } from './book-intake';
import { EditionIntake } from './edition-intake';
import { useEditionArrival } from './edition-visit';
import { checkRows, maxCitations, openProject, projectFile, refreshRow, type ReadSource, type Row } from './project';
import { MemoAction } from './memo-action';
import { ProjectMerge } from './project-merge';
import { ProjectReview } from './project-review';
import type { Source } from './source';

type Undo = { action: 'remove' | 'merge' | 'chapters'; rows: Row[]; chapters: Chapter[] | undefined };
type Task = 'checking' | 'reading' | 'opening';
type Focus = 'search' | 'location' | 'list' | 'listStart' | 'output' | 'authors';

export function CiteWorkspace({
  locale,
  find,
  read,
  initial,
  initialVideo,
}: {
  locale: Locale;
  find: Finder;
  read: ReadSource;
  initial?: string | undefined;
  initialVideo?: VideoReference | undefined;
}) {
  const o = { locale };
  const [rows, setRows] = useState<Row[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>();
  const order = orderOf(rows, chapters);
  const [undo, setUndo] = useState<Undo>();
  const [draft, setDraft] = useState<Draft>();
  const [choosing, setChoosing] = useState(false);
  const [output, setOutput] = useState<'text' | 'inline' | ExportReturn | false>(false);
  // Start a new preview even if the entire recheck finishes in one React batch.
  const [check, setCheck] = useState(0);
  const [numbered, setNumbered] = useState(false);
  const [task, setTask] = useState<Task>();
  const [notice, setNotice] = useState('');
  const [focus, setFocus] = useState<Focus>();
  const request = useRef<AbortController | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const editions = useEditionArrival(locale);
  const [panel, setPanel] = useState<'compare' | 'import' | 'merge' | 'editions' | 'chapters'>(
    editions && !initial ? 'editions' : undefined,
  );
  const merge = useRef<HTMLButtonElement>(null);
  const intake = useRef<HTMLButtonElement>(null);
  const compare = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [origin] = useState(() => {
    try {
      return browserPublicOrigin();
    } catch {
      return '';
    }
  });
  const active = !!draft || !!task;
  const dirty = !!rows.length || !!draft?.location || !!draft?.authors.length || !!draft?.passage;
  useAuthoringDeparture(
    dirty,
    false,
    JSON.stringify([
      rows.map(({ id, location, authors, video }) => [id, location, authors, video]),
      draft?.passage,
      draft?.authors,
      draft?.location,
      draft?.locationSource,
      draft?.id,
      numbered,
      chapters,
    ]),
    undefined,
    () => request.current?.abort(),
  );
  useLayoutEffect(() => {
    if (!focus || task) return;
    const bibliography = focus === 'list' || focus === 'listStart';
    const target = bibliography
      ? list.current
      : focus === 'search'
        ? main.current?.querySelector<HTMLInputElement>('input[role="combobox"],input')
        : focus === 'authors'
          ? main.current?.querySelector<HTMLElement>('[data-author-fields] input,[data-author-fields] button:enabled')
          : focus === 'location'
            ? main.current?.querySelector<HTMLInputElement>('input')
            : main.current;
    const region = bibliography ? list.current : main.current;
    (target ?? region)?.focus({ preventScroll: true });
    region?.scrollIntoView({ block: focus === 'list' ? 'nearest' : 'start' });
    setFocus(undefined);
  }, [focus, task]);
  function begin(kind: Task) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setTask(kind);
    setNotice('');
    setOutput(false);
    return controller.signal;
  }
  function reset(target: Focus) {
    request.current?.abort();
    setTask(undefined);
    setDraft(undefined);
    setChoosing(false);
    setOutput(false);
    setNotice('');
    setFocus(target);
  }
  async function inspect(
    id: string,
    position: number | null,
    location: string,
    isbn?: string,
    returnTo?: Draft['returnTo'],
    pin?: VideoReference,
  ) {
    const signal = begin('reading');
    const fresh = await read(id, signal).catch(() => null);
    if (signal.aborted) return;
    const source = fresh?.id === id ? fresh : null;
    // Refresh every occurrence, even when the writer cancels or was choosing a replacement.
    setRows((current) => current.map((row) => (row.id === id ? refreshRow(row, source) : row)));
    const matches = !isbn || (!!source?.isbn && normalizeBookIsbn(source.isbn) === isbn);
    // Remember where the writer checked the locator, even across retries or multiple replacements.
    const locationSource = draft?.locationSource ?? id;
    const previous = pin ?? (position === null ? undefined : rows[position]?.video);
    const passage =
      !pin && draft?.id === id ? draft.passage : previous?.subjectId === id ? savedPassage(previous) : undefined;
    const authors = rows.find((row) => row.id === id)?.authors ?? [];
    setDraft({
      id,
      position,
      location,
      locationSource,
      passage,
      isbn,
      source: matches ? source : null,
      authors,
      returnTo: returnTo ?? draft?.returnTo,
    });
    setChoosing(false);
    setTask(undefined);
    setFocus(typeof returnTo === 'object' ? returnTo.focus : returnTo ? 'authors' : 'location');
  }
  useEffect(() => {
    if (initial) void inspect(initial, null, '', undefined, undefined, initialVideo);
    return () => request.current?.abort();
  }, [initial]);
  useEffect(() => {
    if (!output) return;
    const expire = () => setOutput(false);
    const timer = window.setTimeout(expire, 120000);
    window.addEventListener('pagehide', expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', expire);
    };
  }, [output]);
  function choose(source: Source) {
    const id = source.id;
    const authors = rows.find((row) => row.id === id)?.authors ?? [];
    setRows((current) => current.map((row) => (row.id === id ? refreshRow(row, source) : row)));
    setDraft({ id, source, location: '', locationSource: id, position: null, authors });
  }
  function commit(source: Source, location: string, authors: Author[], video?: VideoReference) {
    if (!draft) return;
    const next: Row = { id: source.id, revision: source.revision, source, location, ...(video && { video }) };
    const position = draft.position;
    if (position === null && rows.length >= maxCitations) return;
    // A location is local to one row. A reader credit belongs to every passage from this exact book.
    const entries = position === null ? [...rows, next] : rows.map((row, index) => (index === position ? next : row));
    const corrected = entries.map((row: Row) => {
      if (row.id !== source.id) return row;
      const { authors: _previous, ...rest } = row;
      return authors.length ? { ...rest, authors } : rest;
    });
    setRows(corrected);
    setUndo(undefined);
    if (panel === 'import' || panel === 'editions') {
      setDraft(undefined);
      if (corrected.length === maxCitations || (panel === 'editions' && corrected.length === editions?.length)) {
        setPanel(undefined);
        setFocus('listStart');
      }
    } else reset('list');
    if (draft.returnTo) void recheck(draft.returnTo, undefined, corrected);
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    if (chapters) setChapters(remapChapters(chapters, rows, next));
    setRows(next);
    setOutput(false);
    setUndo(undefined);
    setNotice(m.cite_moved({ position: to + 1 }, o));
  }
  function remove(index: number) {
    if (chapters && order.includes(index)) return;
    const next = rows.filter((_, i) => i !== index);
    setUndo({ action: 'remove', rows, chapters });
    if (chapters) setChapters(remapChapters(chapters, rows, next));
    setRows(next);
    reset('list');
  }
  async function recheck(
    action: 'preview' | 'restore' | 'undo' | 'merge' | ExportReturn,
    input?: File,
    current = rows,
    layout = chapters,
  ) {
    const signal = begin(input ? 'opening' : 'checking');
    try {
      const project = input ? await openProject(input) : undefined;
      if (signal.aborted) return;
      const entries = project?.citations ?? current;
      const plan = project ? project.chapters : action === 'undo' ? undo?.chapters : layout;
      const exporting = action !== 'restore' && action !== 'undo' && action !== 'merge';
      const next = await checkRows(entries, read, signal, exporting ? plan : undefined);
      if (signal.aborted) return;
      setRows(next);
      setChapters(plan);
      if (action === 'merge') setUndo({ action, rows, chapters });
      if (action === 'restore' || action === 'undo') setUndo(undefined);
      if (project) setNumbered(project.numbered);
      if (orderOf(next, plan).some((index) => next[index]!.review)) {
        setNotice(m.cite_review({}, o));
        setFocus(action === 'merge' ? 'listStart' : 'list');
      } else if (action === 'merge' || action === 'undo') setFocus('listStart');
      else if (action !== 'restore') {
        setCheck((previous) => previous + 1);
        setOutput(action === 'preview' ? (plan ? 'inline' : 'text') : action);
        setFocus('output');
      } else setFocus('list');
    } catch {
      if (!signal.aborted)
        setNotice(input ? m.cite_invalid_file({ product: productName('cite', locale) }, o) : m.cite_unavailable({}, o));
    } finally {
      if (!signal.aborted) setTask(undefined);
    }
  }
  function download(text: string, format: 'text' | 'csl' | 'bib' | 'project') {
    const filename = {
      text: 'bibliography.txt',
      bib: 'bibliography.bib',
      csl: 'bibliography.csl.json',
      project: 'citations.rezics.json',
    }[format];
    try {
      setNotice('');
      downloadLocalBlob(
        new Blob([text], {
          type: format === 'text' || format === 'bib' ? 'text/plain;charset=utf-8' : 'application/json',
        }),
        filename,
      );
      return true;
    } catch {
      // Structured files report failures beside the download control, below their preview.
      if (format === 'project' || format === 'text') setNotice(m.literary_reader_citation_download_failed({}, o));
      return false;
    }
  }
  if (!origin) return <p role="alert">{m.subject_citation_unavailable({}, o)}</p>;
  const populated = !!rows.length || !!undo;
  const canFind = rows.length < maxCitations || choosing;
  return (
    <article
      className={`mx-auto w-full min-w-0 space-y-6 px-1 pb-16 [overflow-wrap:anywhere] ${populated || panel ? 'max-w-6xl' : 'max-w-2xl'}`}
    >
      <ProductHeading product="cite" locale={locale} />
      {panel === 'editions' && editions && (
        <EditionIntake
          ids={editions}
          locale={locale}
          origin={origin}
          read={read}
          rows={rows}
          draft={draft}
          change={setDraft}
          choose={choose}
          save={commit}
          close={() => {
            setPanel(undefined);
            setFocus(rows.length ? 'listStart' : 'search');
          }}
        />
      )}
      {panel === 'import' && (
        <BookIntake
          locale={locale}
          origin={origin}
          find={find}
          read={read}
          rows={rows}
          draft={draft}
          change={setDraft}
          save={commit}
          choose={choose}
          close={() => {
            setPanel(undefined);
            if (rows.length) setFocus('listStart');
            else requestAnimationFrame(() => intake.current?.focus());
          }}
        />
      )}
      {panel === 'chapters' && (
        <ChapterOrder
          locale={locale}
          rows={rows}
          chapters={chapters}
          cancel={() => {
            setPanel(undefined);
            setFocus('listStart');
          }}
          apply={(pool, plan) => {
            setPanel(undefined);
            setUndo({ action: 'chapters', rows, chapters });
            setRows(pool);
            setChapters(plan);
            if (plan) void recheck('preview', undefined, pool, plan);
            else reset('listStart');
          }}
        />
      )}
      {panel === 'merge' && (
        <ProjectMerge
          chapters={chapters}
          locale={locale}
          rows={rows}
          numbered={numbered}
          read={read}
          refresh={(sources) =>
            setRows((current) =>
              current.map((row) => (sources.has(row.id) ? refreshRow(row, sources.get(row.id) ?? null) : row)),
            )
          }
          apply={(combined) => {
            setPanel(undefined);
            void recheck('merge', undefined, combined);
          }}
          close={() => {
            setPanel(undefined);
            requestAnimationFrame(() => merge.current?.focus());
          }}
        />
      )}
      {panel === 'compare' && (
        <ProjectReview
          locale={locale}
          close={() => {
            setPanel(undefined);
            requestAnimationFrame(() => compare.current?.focus());
          }}
        />
      )}
      {!panel && !rows.length && !active && (
        <input
          type="file"
          ref={file}
          hidden
          accept=".json,application/json"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (selected) void recheck('restore', selected);
          }}
        />
      )}
      {populated && !panel && (
        <Button type="button" variant="link" className="ui-control lg:hidden" onClick={() => setFocus('list')}>
          {chapters ? m.cite_draft_pool({}, o) : m.cite_bibliography({}, o)} ({rows.length})
        </Button>
      )}
      <div
        hidden={!!panel}
        className={`grid min-w-0 items-start gap-8 ${populated ? 'lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:gap-10' : ''}`}
      >
        <div ref={main} tabIndex={-1} className="min-w-0 scroll-mt-36 space-y-4 outline-none lg:scroll-mt-24">
          {notice && (
            <p role="status" className="text-sm font-medium">
              {notice}
            </p>
          )}
          {panel === 'import' || panel === 'editions' ? null : task ? (
            <div className="space-y-3">
              <p role="status">{task === 'reading' ? m.candidate_loading({}, o) : m.cite_checking({}, o)}</p>
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                onClick={() => {
                  request.current?.abort();
                  setTask(undefined);
                  setFocus(draft && !choosing ? 'location' : 'search');
                }}
              >
                {m.action_cancel({}, o)}
              </Button>
            </div>
          ) : output ? (
            <Output
              key={check}
              rows={order.map((index) => rows[index]!)}
              chapters={chapters}
              locale={locale}
              origin={origin}
              start={output}
              correct={(index, format) => {
                const slot = order[index]!;
                void inspect(rows[slot]!.id, slot, rows[slot]!.location, undefined, format);
              }}
              numbered={numbered}
              toggle={() => setNumbered(!numbered)}
              download={download}
              close={() => reset('list')}
            />
          ) : draft && !choosing ? (
            <>
              {chapters && draft.position !== null && order.includes(draft.position) && (
                <p className="text-sm font-medium">
                  {m.cite_draft_all({ count: order.filter((i) => i === draft.position).length }, o)}
                </p>
              )}
              <Editor
                locale={locale}
                origin={origin}
                draft={draft}
                rows={rows}
                change={(location) => {
                  setDraft({ ...draft, location, locationSource: draft.id });
                  if (location === draft.location) setFocus('location');
                }}
                changePassage={(passage) => setDraft({ ...draft, passage })}
                changeAuthors={(authors) => setDraft({ ...draft, authors })}
                save={commit}
                replace={() => {
                  setChoosing(true);
                  setFocus('search');
                }}
                cancel={() => {
                  reset(draft.position === null ? 'search' : 'list');
                  if (draft.returnTo) void recheck(draft.returnTo);
                }}
                retry={() => void inspect(draft.id, draft.position, draft.location, draft.isbn)}
              />
            </>
          ) : canFind ? (
            <>
              {draft && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setChoosing(false);
                      setFocus('location');
                    }}
                  >
                    {m.atlas_reader_back({}, o)}
                  </Button>
                  <bdi>{draft.location}</bdi>
                </div>
              )}
              <FinderField
                locale={locale}
                find={find}
                action={
                  !rows.length &&
                  !active && (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      onClick={() => file.current?.click()}
                    >
                      <FolderOpen aria-hidden />
                      {m.cite_open({}, o)}
                    </Button>
                  )
                }
                choose={(id, isbn, video) =>
                  void inspect(id, draft?.position ?? null, draft?.location ?? '', isbn, undefined, video)
                }
              />
              {!populated && (
                <p className="border-t pt-4 text-sm text-muted-foreground">
                  {m.cite_start({ limit: maxCitations }, o)}
                </p>
              )}
            </>
          ) : (
            <p role="status">{m.cite_full({ limit: maxCitations }, o)}</p>
          )}
          {!active && (
            <div className="flex flex-wrap gap-2">
              {canFind && (
                <Button
                  ref={intake}
                  type="button"
                  className="ui-control"
                  variant="outline"
                  onClick={() => {
                    setOutput(false);
                    setNotice('');
                    setPanel('import');
                  }}
                >
                  <FileInput aria-hidden />
                  {m.cite_intake_open({}, o)}
                </Button>
              )}
              {!!rows.length && !output && (
                <Button
                  ref={merge}
                  type="button"
                  className="ui-control"
                  variant="outline"
                  onClick={() => setPanel('merge')}
                >
                  <ListPlus aria-hidden />
                  {m.cite_merge_open({}, o)}
                </Button>
              )}
              <Button
                ref={compare}
                type="button"
                className="ui-control"
                variant="outline"
                onClick={() => setPanel('compare')}
              >
                <GitCompareArrows aria-hidden />
                {m.cite_history_compare({}, o)}
              </Button>
            </div>
          )}
        </div>
        {populated && (
          <div
            ref={list}
            tabIndex={-1}
            className="min-w-0 scroll-mt-24 space-y-2 border-t pt-5 outline-none lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0"
          >
            <Bibliography
              writing={
                <MemoAction
                  rows={rows}
                  chapters={chapters}
                  locked={active}
                  origin={origin}
                  read={read}
                  refresh={setRows}
                  start={() => {
                    setOutput(false);
                    setNotice('');
                  }}
                />
              }
              chapters={chapters}
              arrange={() => {
                setNotice('');
                setOutput(false);
                setPanel('chapters');
              }}
              locale={locale}
              rows={rows}
              focusRow={draft?.position ?? null}
              locked={active}
              edit={(index) => void inspect(rows[index]!.id, index, rows[index]!.location)}
              remove={remove}
              move={move}
              again={(index) => void inspect(rows[index]!.id, null, '')}
              undo={undo && { action: undo.action, restore: () => void recheck('undo', undefined, undo.rows) }}
              save={() => download(projectFile(rows, numbered, chapters), 'project')}
              preview={() => void recheck('preview')}
            />
            {canFind && !active && rows.length > 2 && (
              <Button type="button" className="ui-control-sm lg:hidden" variant="link" onClick={() => reset('search')}>
                {m.cite_find({}, o)}
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

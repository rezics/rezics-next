import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { FolderOpen } from 'lucide-react';
import { normalizeBookIsbn } from '../../../books/catalogue/isbn-intake';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { browserPublicOrigin } from '../../../shell/origin';
import { ProductHeading } from '../../../shell/page-heading';
import { productName } from '../../../shell/product-navigation';
import { useAuthoringDeparture } from '../../../threads/authoring-departure';
import { Bibliography, Output } from './bibliography';
import { Editor, FinderField, type Draft } from './editor';
import type { Finder } from './find';
import { checkRows, maxCitations, openProject, projectFile, refreshRow, type ReadSource, type Row } from './project';
import type { Source } from './source';

type Removed = { row: Row; index: number };
type Task = 'checking' | 'reading' | 'opening';
type Focus = 'search' | 'location' | 'list' | 'output';

export function CiteWorkspace({
  locale,
  find,
  read,
  initial,
}: {
  locale: Locale;
  find: Finder;
  read: ReadSource;
  initial?: string | undefined;
}) {
  const o = { locale };
  const [rows, setRows] = useState<Row[]>([]);
  const [removed, setRemoved] = useState<Removed>();
  const [draft, setDraft] = useState<Draft>();
  const [choosing, setChoosing] = useState(false);
  const [output, setOutput] = useState(false);
  const [numbered, setNumbered] = useState(false);
  const [task, setTask] = useState<Task>();
  const [notice, setNotice] = useState('');
  const [focus, setFocus] = useState<Focus>();
  const request = useRef<AbortController | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [origin] = useState(() => {
    try {
      return browserPublicOrigin();
    } catch {
      return '';
    }
  });
  const active = !!draft || !!task;
  const dirty = !!rows.length || !!draft?.location;
  useAuthoringDeparture(
    dirty,
    false,
    JSON.stringify([
      rows.map(({ id, location }) => [id, location]),
      draft?.location,
      draft?.locationSource,
      draft?.id,
      numbered,
    ]),
    undefined,
    () => request.current?.abort(),
  );
  useLayoutEffect(() => {
    if (!focus || task) return;
    const target =
      focus === 'list'
        ? list.current
        : focus === 'search'
          ? main.current?.querySelector<HTMLInputElement>('input[role="combobox"],input')
          : focus === 'location'
            ? main.current?.querySelector<HTMLInputElement>('input')
            : main.current;
    const region = focus === 'list' ? list.current : main.current;
    (target ?? region)?.focus({ preventScroll: true });
    region?.scrollIntoView({ block: 'nearest' });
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
  async function inspect(id: string, position: number | null, location: string, isbn?: string) {
    const signal = begin('reading');
    const fresh = await read(id, signal).catch(() => null);
    if (signal.aborted) return;
    const source = fresh?.id === id ? fresh : null;
    // Refresh every occurrence, even when the writer cancels or was choosing a replacement.
    setRows((current) => current.map((row) => (row.id === id ? refreshRow(row, source) : row)));
    const matches = !isbn || (!!source?.isbn && normalizeBookIsbn(source.isbn) === isbn);
    // Remember where the writer checked the locator, even across retries or multiple replacements.
    const locationSource = draft?.locationSource ?? id;
    setDraft({ id, position, location, locationSource, isbn, source: matches ? source : null });
    setChoosing(false);
    setTask(undefined);
    setFocus('location');
  }
  useEffect(() => {
    if (initial) void inspect(initial, null, '');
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
  function commit(source: Source, location: string) {
    if (!draft) return;
    const next = { id: source.id, revision: source.revision, source, location };
    const position = draft.position;
    if (position === null && rows.length >= maxCitations) return;
    setRows(position === null ? [...rows, next] : rows.map((row, index) => (index === position ? next : row)));
    setRemoved(undefined);
    reset('list');
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    setRows(next);
    setOutput(false);
    setRemoved(undefined);
    setNotice(m.cite_moved({ position: to + 1 }, o));
  }
  function remove(index: number) {
    setRemoved({ row: rows[index]!, index });
    setRows(rows.filter((_, i) => i !== index));
    reset('list');
  }
  async function recheck(action: 'preview' | 'restore' | 'undo', input?: File) {
    const signal = begin(input ? 'opening' : 'checking');
    try {
      const project = input ? await openProject(input) : undefined;
      if (signal.aborted) return;
      const entries: Row[] = project?.citations ?? [...rows];
      if (action === 'undo' && removed) entries.splice(removed.index, 0, removed.row);
      const next = await checkRows(entries, read, signal);
      if (signal.aborted) return;
      setRows(next);
      setRemoved(undefined);
      if (project) setNumbered(project.numbered);
      if (next.some((row) => row.review)) {
        setNotice(m.cite_review({}, o));
        setFocus('list');
      } else if (action === 'preview') {
        setOutput(true);
        setFocus('output');
      } else setFocus('list');
    } catch {
      if (!signal.aborted)
        setNotice(input ? m.cite_invalid_file({ product: productName('cite', locale) }, o) : m.cite_unavailable({}, o));
    } finally {
      if (!signal.aborted) setTask(undefined);
    }
  }
  function download(text: string, format: 'text' | 'csl' | 'project') {
    const filename = { text: 'bibliography.txt', csl: 'bibliography.csl.json', project: 'citations.rezics.json' }[
      format
    ];
    try {
      setNotice('');
      downloadLocalBlob(
        new Blob([text], {
          type: format === 'text' ? 'text/plain;charset=utf-8' : 'application/json',
        }),
        filename,
      );
    } catch {
      setNotice(m.literary_reader_citation_download_failed({}, o));
    }
  }
  if (!origin) return <p role="alert">{m.subject_citation_unavailable({}, o)}</p>;
  const populated = !!rows.length || !!removed;
  const canFind = rows.length < maxCitations || choosing;
  return (
    <article
      className={`mx-auto w-full min-w-0 space-y-6 px-1 pb-16 [overflow-wrap:anywhere] ${populated ? 'max-w-6xl' : 'max-w-2xl'}`}
    >
      <ProductHeading product="cite" locale={locale} />
      {!rows.length && !active && (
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
      {populated && (
        <Button type="button" variant="link" className="ui-control lg:hidden" onClick={() => setFocus('list')}>
          {m.cite_bibliography({}, o)} ({rows.length})
        </Button>
      )}
      <div
        className={`grid min-w-0 items-start gap-8 ${populated ? 'lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:gap-10' : ''}`}
      >
        <div ref={main} tabIndex={-1} className="min-w-0 scroll-mt-36 space-y-4 outline-none lg:scroll-mt-24">
          {notice && (
            <p role="status" className="text-sm font-medium">
              {notice}
            </p>
          )}
          {task ? (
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
              rows={rows}
              locale={locale}
              origin={origin}
              numbered={numbered}
              toggle={() => setNumbered(!numbered)}
              download={download}
              close={() => reset('list')}
            />
          ) : draft && !choosing ? (
            <Editor
              locale={locale}
              origin={origin}
              draft={draft}
              rows={rows}
              change={(location) => {
                setDraft({ ...draft, location, locationSource: draft.id });
                if (location === draft.location) setFocus('location');
              }}
              save={commit}
              replace={() => {
                setChoosing(true);
                setFocus('search');
              }}
              cancel={() => reset(draft.position === null ? 'search' : 'list')}
              retry={() => void inspect(draft.id, draft.position, draft.location, draft.isbn)}
            />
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
                choose={(id, isbn) => void inspect(id, draft?.position ?? null, draft?.location ?? '', isbn)}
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
        </div>
        {populated && (
          <div
            ref={list}
            tabIndex={-1}
            className="min-w-0 scroll-mt-24 space-y-2 border-t pt-5 outline-none lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0"
          >
            <Bibliography
              locale={locale}
              rows={rows}
              focusRow={draft?.position ?? null}
              locked={active}
              edit={(index) => void inspect(rows[index]!.id, index, rows[index]!.location)}
              remove={remove}
              move={move}
              again={(index) => void inspect(rows[index]!.id, null, '')}
              undo={removed ? () => void recheck('undo') : undefined}
              save={() => download(projectFile(rows, numbered), 'project')}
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

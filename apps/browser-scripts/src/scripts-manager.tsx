import { useEffect, useRef, useState } from 'react';
import { CircleCheck, CodeXml, FileUp, Plus, RefreshCw } from 'lucide-react';
import type { Request } from '@rezics/browser-sdk';
import { LoadingFeedbackProvider, useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Community } from './community';
import type { ManagerState, Edit } from './catalogue';
import { bundledNamespace, fileLimit, latest, readRelease, sameRelease, starter, type Release } from './release';
import { Review, href, installationStatus, type StartResult } from './review';
import { Editor, Guide, Inbox } from './tools';
import { Services, useManagerServices, type ManagerServices } from './services';

const pages = ['catalogue', 'community', 'installed', 'requests', 'sdk'];

function catalogue(state: ManagerState, page: string, filter: string) {
  const { releases, installed } = state.book;
  const query = filter.trim().toLowerCase();
  const packages = new Set(
    releases
      .filter((row) =>
        [row.name, row.namespace, row.description, row.author, ...row.sites].join(' ').toLowerCase().includes(query),
      )
      .map((row) => row.packageId),
  );
  return [...packages]
    .flatMap((id) => {
      const newest = latest(releases, id);
      const entry = installed.find((item) => item.packageId === id);
      const current = entry && releases.find((row) => sameRelease(entry, row));
      const release = page === 'installed' ? current : newest;
      if (!release) return [];
      const status = entry && installationStatus(state, entry).label;
      return [{ release, current, status, update: current && current !== newest ? newest : undefined }];
    })
    .sort((a, b) => a.release.name.localeCompare(b.release.name));
}

export function ScriptsManager({ services, mark = './mark.svg' }: { services: ManagerServices; mark?: string }) {
  return (
    <div className="scripts-app">
      <Services value={services}>
        <LoadingFeedbackProvider label="Updating scripts">
          <App mark={mark} />
        </LoadingFeedbackProvider>
      </Services>
    </div>
  );
}

function App({ mark }: { mark: string }) {
  const services = useManagerServices();
  const { command, navigate } = services;
  const [state, setState] = useState<ManagerState>();
  const [inbox, setInbox] = useState<Request[]>([]);
  const [path, setPath] = useState(services.path);
  const [filter, setFilter] = useState('');
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<StartResult | 'unavailable'>();
  const [busy, setBusy] = useState(false);
  const page = path.slice(1).split('/')[0] || 'catalogue';
  useLoadingFeedback(busy);

  async function run(operation: () => Promise<void>) {
    setError('');
    setNotice('');
    setResult(undefined);
    setBusy(true);
    try {
      await operation();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not finish this action.');
    } finally {
      setBusy(false);
    }
  }
  function refresh(retry?: Release) {
    void run(async () => {
      const next = await command({ type: 'load' });
      setState(next);
      if (retry) {
        setResult({ action: 'retry', release: retry, revision: next.book.revision });
      } else if (state && !state.available) {
        if (next.available) setNotice('Chrome user scripts are available again.');
        else setResult('unavailable');
      }
    });
  }

  useEffect(() => {
    refresh();
    return services.subscribe({
      navigate(path) {
        setPath(path);
        setError('');
        setResult(undefined);
      },
      inbox: setInbox,
      reload() {
        void command({ type: 'load' }).then(setState, () => setError('Refresh to check site access.'));
      },
    });
  }, [services]);
  useEffect(() => {
    if (draft !== undefined) return services.protectDraft();
  }, [draft, services]);

  function openEditor(release?: Release) {
    if (draft !== undefined && release) {
      setError('Save or discard the current draft before editing another script.');
      return;
    }
    setDraft(
      draft ??
        (release?.namespace === bundledNamespace
          ? release.source
              .replace('@namespace rezics.com', '@namespace local')
              .replace('@author REZICS', '@author Local')
          : (release?.source ?? starter)),
    );
    navigate('#editor');
  }

  async function apply(edit: Edit, savingDraft = false) {
    if (!state) return;
    if (edit.type === 'apply') {
      const previous = state.book.installed.find((entry) => entry.packageId === edit.release.packageId);
      const origins = edit.sites.filter((site) => !previous?.sites.includes(site));
      if (origins.length && !(await services.requestSites(origins)))
        throw new Error('Site access was declined. Nothing changed. Review the selected sites and submit again.');
    }
    const next = await command({ type: 'edit', revision: state.book.revision, edit });
    setState(next);
    if (edit.type === 'save') {
      if (savingDraft) setDraft(undefined);
      setFilter('');
      navigate(href('catalogue', readRelease(edit.source)));
      setNotice('Saved in your catalogue. Review site access before installing.');
    } else if (edit.type === 'apply') {
      setResult({ action: 'saved', release: edit.release, revision: next.book.revision });
    } else {
      navigate('#catalogue');
      setNotice(
        edit.type === 'delete' ? 'Release deleted.' : 'Script uninstalled. Reload open pages to stop existing code.',
      );
    }
  }

  function importFile() {
    void run(async () => {
      const input = await services.chooseFile('.user.js,.js');
      if (!input) return;
      if (input.size > fileLimit) throw new Error('Choose a script up to 64 KiB.');
      const source = new TextDecoder('utf-8', { fatal: true }).decode(await input.arrayBuffer());
      await apply({ type: 'save', source });
    });
  }

  const rows = state ? catalogue(state, page, filter) : [];
  const exact = state?.book.releases.find((release) => href(page, release) === path);
  const detail = path.includes('/');
  const match = rows.some((row) => row.release.packageId === exact?.packageId);
  const chosen = detail ? (match ? exact : undefined) : rows[0]?.release;
  const outcome =
    result &&
    result !== 'unavailable' &&
    result.revision === state?.book.revision &&
    chosen &&
    sameRelease(result.release, chosen)
      ? result
      : undefined;
  const list = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const last = useRef(path);
  useEffect(() => {
    if (error || notice) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [error, notice]);
  useEffect(() => {
    const previous = last.current;
    last.current = path;
    if (previous === path) return;
    if (detail) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.closest('header')?.scrollIntoView({ block: 'nearest' });
    } else if (previous.startsWith(path + '/')) {
      const packageId = previous.split('/')[1];
      const link = Array.from(list.current?.querySelectorAll('a') ?? []).find((a) => a.dataset.package === packageId);
      link?.focus();
    }
  }, [path, detail]);
  const title = page === 'installed' ? 'Installed' : 'Catalogue';
  return (
    <>
      <header className="mast">
        <div className="frame">
          <a className="brand" href="#catalogue">
            <img src={mark} alt="" width="28" height="28" />
            REZICS <span>Scripts</span>
          </a>
          <nav aria-label="Scripts">
            {pages.map((item) => (
              <a key={item} href={'#' + item} aria-current={page === item ? 'page' : undefined}>
                {item === 'sdk' ? 'SDK' : item[0]!.toUpperCase() + item.slice(1)}
                {item === 'requests' && inbox.length > 0 && <strong> {inbox.length}</strong>}
              </a>
            ))}
          </nav>
          <div className="tools">
            <Button size="sm" disabled={!state || busy} variant="outline" onClick={importFile}>
              <FileUp />
              Import
            </Button>
            <Button size="sm" disabled={busy} onClick={() => openEditor()}>
              <Plus />
              {draft !== undefined ? 'Draft' : 'New script'}
            </Button>
          </div>
        </div>
      </header>
      <main className="frame">
        {(error || (state && !state.available)) && (
          <div ref={error ? feedback : undefined} className="notice line" role="alert">
            <div>
              {error && <p>{error}</p>}
              {state && !state.available && (
                <p>
                  User scripts are {result === 'unavailable' && 'still '}unavailable in Chrome. In Chrome Extensions,
                  open Details for REZICS Scripts and turn on Allow User Scripts. Reload the extension if needed.
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => refresh()}>
              <RefreshCw />
              {error ? 'Refresh access' : 'Check again'}
            </Button>
          </div>
        )}
        {notice && (
          <div ref={notice && !error ? feedback : undefined} className="success tools" role="status">
            <CircleCheck size={16} />
            {notice}
          </div>
        )}
        {page === 'community' ? (
          <Community busy={busy || !state} accept={(source) => apply({ type: 'save', source })} />
        ) : page === 'sdk' ? (
          <div className="narrow">
            <Guide />
          </div>
        ) : page === 'requests' ? (
          <div className="narrow">
            <Inbox
              busy={busy}
              inbox={inbox}
              dismiss={(id) => void run(async () => setState(await command({ type: 'dismiss', id })))}
            />
          </div>
        ) : page === 'editor' ? (
          <div className="narrow">
            <Editor
              draft={draft ?? starter}
              change={setDraft}
              busy={busy || !state}
              save={() => void run(() => apply({ type: 'save', source: draft ?? starter }, true))}
            />
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setDraft(undefined);
                navigate('#catalogue');
              }}
            >
              Discard draft
            </Button>
          </div>
        ) : (
          state && (
            <div className="browser" data-detail={!!(detail && chosen)}>
              <aside ref={list}>
                <ListToolbar
                  label={title}
                  scope={<h1>{title}</h1>}
                  scopeClassName="basis-full"
                  className="gap-y-2"
                  filters={
                    <Input
                      className="min-w-0 flex-1"
                      aria-label="Search scripts"
                      placeholder="Search scripts or sites"
                      type="search"
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                    />
                  }
                  actions={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label="Refresh access"
                      disabled={busy}
                      onClick={() => refresh()}
                    >
                      <RefreshCw />
                    </Button>
                  }
                />
                <ul>
                  {rows.map(({ release, current, status, update }) => {
                    const active = detail && release.packageId === chosen?.packageId;
                    return (
                      <ListRow key={release.packageId} forceOverlay={active}>
                        <ListRowLink
                          data-package={encodeURIComponent(release.packageId)}
                          href={href(page, release)}
                          aria-current={active ? 'true' : undefined}
                        >
                          {release.name}
                        </ListRowLink>
                        <CodeXml size={18} />
                        <div>
                          <b>{release.name}</b>
                          <p>
                            {release.namespace === bundledNamespace
                              ? 'Bundled'
                              : release.namespace === 'local'
                                ? 'Local file'
                                : 'Local · ' + release.namespace}{' '}
                            · {current?.version ?? release.version}
                            {current && ' · ' + status}
                          </p>
                          {update && <strong>Update to {update.version} available</strong>}
                        </div>
                      </ListRow>
                    );
                  })}
                </ul>
                {!rows.length && <p>{filter ? 'No matches.' : 'No installed scripts yet.'}</p>}
              </aside>
              {chosen ? (
                <Review
                  key={JSON.stringify([detail, chosen.packageId, chosen.version, state.book.revision])}
                  page={page}
                  title={title}
                  heading={heading}
                  state={state}
                  release={chosen}
                  busy={busy}
                  result={outcome}
                  retry={() => refresh(chosen)}
                  clearSearch={() => setFilter('')}
                  submit={(edit) => void run(() => apply(edit))}
                  edit={openEditor}
                />
              ) : (
                <div className="empty">
                  {detail && !match && <p>This release is outside the current list.</p>}
                  {detail && rows.length ? (
                    <a className="link" href={'#' + page}>
                      Show {title}
                    </a>
                  ) : filter ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setFilter('');
                        navigate('#' + page);
                      }}
                    >
                      Clear search
                    </Button>
                  ) : (
                    <a className="link" href="#catalogue">
                      Browse the catalogue
                    </a>
                  )}
                </div>
              )}
            </div>
          )
        )}
      </main>
    </>
  );
}

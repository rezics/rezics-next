import { useEffect, useId, useRef, useState } from 'react';
import { CircleCheck, FileUp, Plus } from 'lucide-react';
import type { Request } from '@rezics/browser-sdk';
import { LoadingFeedbackProvider, useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Community } from './community';
import { DraftDecision, sameSource, startDraft, useEditorPosition, type Draft, type Reset } from './draft';
import { catalogueChanged, type ManagerState, type Edit } from './catalogue';
import { bundledNamespace, fileLimit, latest, readRelease, sameRelease, starter, type Release } from './release';
import { Review, href, installationStatus, type StartResult } from './review';
import { rejectedSave, type SaveFailure } from './save-feedback';
import { Editor, Guide, Inbox } from './tools';
import { Services, useManagerServices, type ManagerServices } from './services';

const pages = ['catalogue', 'community', 'installed', 'requests', 'sdk'];

const scopes = [
  { value: 'all', label: 'All installed' },
  { value: 'updates', label: 'Updates available' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'failed', label: 'Could not start' },
] as const;
type Scope = (typeof scopes)[number]['value'];

function catalogue(state: ManagerState, installedOnly: boolean, filter: string, scope: Scope) {
  const { releases, installed } = state.book;
  const terms = filter.toLowerCase().split(/\s+/).filter(Boolean);
  function matches(row: Release, sites = row.sites) {
    const text = [row.name, row.namespace, row.version, row.description, row.author, ...sites].join(' ').toLowerCase();
    return terms.every((term) => (/^\d+\.\d+\.\d+$/.test(term) ? row.version === term : text.includes(term)));
  }

  const entries = new Map(installed.map((item) => [item.packageId, item]));
  return [...Map.groupBy(releases, (row) => row.packageId)]
    .flatMap(([id, versions]) => {
      const entry = entries.get(id);
      const current = entry && versions.find((row) => sameRelease(entry, row));
      if (installedOnly && (!current || !matches(current, entry?.sites))) return [];
      const newest = latest(versions, id);
      const update = current && current !== newest ? newest : undefined;
      const status = entry && installationStatus(state, entry);
      if (scope === 'updates' && !update) return [];
      if (scope === 'disabled' && entry?.enabled) return [];
      if (scope === 'failed' && !status?.failed) return [];
      let release = installedOnly ? current : newest;
      if (!installedOnly && release && !matches(release)) {
        const matching = versions.filter((row) => matches(row));
        if (!matching.length) return [];
        release = latest(matching, id);
      }
      if (!release) return [];
      // Catalogue matches belong to one release. Installed matches use only the sites the person saved.
      const sites = installedOnly ? (entry?.sites ?? []) : release.sites;
      const matchesSite = (site: string) => terms.some((term) => site.includes(term));
      const hosts = sites
        .toSorted((a, b) => Number(matchesSite(b)) - Number(matchesSite(a)))
        .slice(0, 2)
        .map((site) => site.slice(8, -2));
      return [{ release, current, status, update, newest, hosts, moreSites: sites.length - hosts.length }];
    })
    .sort(
      (a, b) => a.release.name.localeCompare(b.release.name) || a.release.namespace.localeCompare(b.release.namespace),
    );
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
  const [catalogueSearch, setCatalogueSearch] = useState('');
  const [installedSearch, setInstalledSearch] = useState('');
  const [installedScope, setInstalledScope] = useState<Scope>('all');
  const [draft, setDraft] = useState<Draft>();
  const [failure, setFailure] = useState<SaveFailure>();
  const [pending, setPending] = useState<Reset>();
  const { field, remember, begin } = useEditorPosition(draft, !!pending);
  const dirty = !!draft && draft.text !== draft.initial;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<StartResult>();
  const [statusError, setStatusError] = useState('');
  const [requested, request] = useState(0);
  const checked = useRef(0);
  const [busy, setBusy] = useState(false);
  const page = path.slice(1).split('/')[0] || 'catalogue';
  useLoadingFeedback(busy);

  async function run(operation: () => Promise<void>, fail: (message: string) => void = setError) {
    setError('');
    setNotice('');
    setResult(undefined);
    setBusy(true);
    try {
      await operation();
    } catch (problem) {
      fail(problem instanceof Error ? problem.message : 'Could not finish this action.');
    } finally {
      setBusy(false);
    }
  }
  function refresh(retry?: Release) {
    void run(async () => {
      const next = await command({ type: 'load' });
      setState(next);
      setStatusError('');
      if (retry) setResult({ action: 'retry', release: retry, revision: next.book.revision });
    });
  }

  useEffect(() => {
    refresh();
    let frame = 0;
    const reload = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(() => request((value) => value + 1));
    };
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    const unsubscribe = services.subscribe({
      navigate(path) {
        remember();
        setPending(undefined);
        setPath(path);
        setError('');
        setResult(undefined);
      },
      inbox: setInbox,
      reload,
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
      unsubscribe();
    };
  }, [services, remember]);

  useEffect(() => {
    if (busy || requested === checked.current || document.hidden) return;
    let active = true;
    void command({ type: 'status' }).then(
      (next) => {
        if (!active) return;
        checked.current = requested;
        if (!state) setError('');
        setStatusError('');
        setState(next);
      },
      () => {
        if (!active) return;
        checked.current = requested;
        setStatusError('Could not check script availability.');
      },
    );
    return () => {
      active = false;
    };
  }, [busy, requested, command, state]);
  useEffect(() => {
    if (dirty) return services.protectDraft();
  }, [dirty, services]);

  function reset(action: Reset) {
    setFailure(undefined);
    setPending(undefined);
    setNotice('');
    setError('');
    if (action === 'discard') {
      const origin = draft?.origin;
      setDraft(undefined);
      navigate(
        origin && state?.book.releases.some((row) => sameSource(row, origin))
          ? href('catalogue', origin)
          : '#catalogue',
      );
    } else {
      begin();
      if (action === 'clear') setDraft({ initial: '', text: '' });
      else setDraft(startDraft(action === 'starter' ? undefined : action));
      if (page !== 'editor') navigate('#editor');
    }
  }

  function requestReset(action: Reset) {
    if (!dirty) return reset(action);
    remember();
    setPending(action);
  }

  function openEditor(release?: Release) {
    if (release && !(draft?.origin && sameSource(draft.origin, release))) {
      requestReset(release);
      return;
    }
    if (!draft) return reset('starter');
    setNotice('');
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
    const next = await command({ type: 'edit', revision: state.book.revision, edit }).catch(async (error: unknown) => {
      if (error instanceof Error && error.message === catalogueChanged) {
        const latest = await command({ type: 'status' }).catch(() => undefined);
        if (latest) setState(latest);
        else if (!savingDraft) setStatusError('Could not load the latest catalogue.');
      }
      throw error;
    });
    setState(next);
    if (edit.type === 'save') {
      if (savingDraft) {
        setFailure(undefined);
        setDraft(undefined);
      }
      setCatalogueSearch('');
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

  function saveDraft() {
    if (!state) return;
    const source = draft?.text ?? starter;
    void run(
      () => apply({ type: 'save', source }, true),
      (message) => setFailure(rejectedSave(message, state.book.revision, source)),
    );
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

  const installedOnly = page === 'installed';
  const filter = installedOnly ? installedSearch : catalogueSearch;
  const scope = installedOnly ? installedScope : 'all';
  const emptyInstalled = installedOnly && !state?.book.installed.length;
  const rows = state && (installedOnly || page === 'catalogue') ? catalogue(state, installedOnly, filter, scope) : [];
  const exact = state?.book.releases.find((release) => href(page, release) === path);
  const detail = path.includes('/');
  const outcome = result && result.revision === state?.book.revision ? result : undefined;
  const saved = outcome && state?.book.releases.find((row) => sameRelease(row, outcome.release));
  // Keep a completed change visible even when it removes the script from the filtered list.
  const inScope = !installedOnly || state?.book.installed.some((item) => item.packageId === exact?.packageId);
  const chosen = detail ? (inScope ? exact : undefined) : (saved ?? rows[0]?.release);
  const outside = chosen && !rows.some((row) => sameRelease(row.release, chosen));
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
      (link ?? list.current?.querySelector('input'))?.focus();
    }
  }, [path, detail]);
  function refine(query: string, nextScope: Scope) {
    if (installedOnly) {
      setInstalledSearch(query);
      setInstalledScope(nextScope);
    } else setCatalogueSearch(query);
    setResult(undefined);
    if (detail) {
      // Keep focus in the filter when returning from a desktop detail.
      last.current = '#' + page;
      navigate(last.current);
    }
  }
  const title = installedOnly ? 'Installed' : 'Catalogue';
  const rowId = useId();
  return (
    <>
      <header className="mast">
        <div className="frame">
          <a className="brand ui-touch-target" href="#catalogue">
            <img src={mark} alt="" width="28" height="28" />
            REZICS <span>Scripts</span>
          </a>
          <nav aria-label="Scripts">
            {pages.map((item) => (
              <a
                key={item}
                className="ui-touch-target"
                href={'#' + item}
                aria-current={page === item ? 'page' : undefined}
              >
                {item === 'sdk' ? 'SDK' : item[0]!.toUpperCase() + item.slice(1)}
                {item === 'requests' && inbox.length > 0 && <strong> {inbox.length}</strong>}
              </a>
            ))}
          </nav>
          <div className="tools">
            <Button
              size="sm"
              className="ui-control-sm"
              disabled={!state || busy}
              variant="outline"
              onClick={importFile}
            >
              <FileUp />
              Import
            </Button>
            <Button size="sm" className="ui-control-sm" variant="outline" disabled={busy} onClick={() => openEditor()}>
              <Plus />
              {draft !== undefined ? 'Draft' : 'New script'}
            </Button>
          </div>
        </div>
      </header>
      <main className="frame">
        {(error || statusError || (state && !state.available)) && (
          <div ref={error ? feedback : undefined} className="notice line" role="alert">
            <div>
              {error && <p>{error}</p>}
              {statusError && <p>{statusError}</p>}
              {state && !state.available && (
                <p>
                  User scripts are unavailable in Chrome. In Chrome Extensions, open Details for REZICS Scripts and turn
                  on Allow User Scripts. Reload the extension if needed.
                </p>
              )}
            </div>
            {(!state || statusError) && (
              <Button
                variant="outline"
                size="sm"
                className="ui-control-sm"
                disabled={busy}
                onClick={() => (state ? request((value) => value + 1) : refresh())}
              >
                Retry
              </Button>
            )}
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
              field={field}
              draft={draft ?? startDraft()}
              book={state?.book}
              failure={failure}
              reload={() =>
                void run(
                  async () => setState(await command({ type: 'status' })),
                  (reloadError) => setFailure((current) => current && { ...current, reloadError }),
                )
              }
              dirty={dirty}
              change={(text) => {
                setFailure(undefined);
                const current = draft ?? startDraft();
                // Textareas normalize line endings. Keep the exact saved source when edits are undone.
                setDraft({
                  ...current,
                  text: text === current.initial.replace(/\r\n?/g, '\n') ? current.initial : text,
                });
              }}
              reset={requestReset}
              busy={busy || !state}
              save={saveDraft}
            />
          </div>
        ) : (
          state && (
            <div className="browser" data-detail={!!(detail && chosen)}>
              <aside ref={list}>
                <ListToolbar
                  label={title}
                  scope={<h1>{title}</h1>}
                  scopeClassName="basis-full justify-between"
                  className="gap-y-2"
                  fields={
                    !emptyInstalled && (
                      <>
                        <Input
                          aria-label="Search scripts"
                          placeholder={installedOnly ? 'Name, version or saved site' : 'Name, version or site'}
                          type="search"
                          value={filter}
                          onChange={(event) => refine(event.target.value, scope)}
                        />
                        {installedOnly && (
                          <ChoiceField
                            aria-label="Filter installed scripts"
                            value={scope}
                            items={scopes}
                            onValueChange={(value) => refine(filter, value)}
                          />
                        )}
                      </>
                    )
                  }
                />
                <ul>
                  {rows.map(({ release, current, status, update, newest, hosts, moreSites }, index) => {
                    const active = detail && !!chosen && sameRelease(release, chosen);
                    const description = `${rowId}-${index}`;
                    return (
                      <ListRow key={release.packageId} forceOverlay={active}>
                        <ListRowLink
                          data-package={encodeURIComponent(release.packageId)}
                          href={href(page, release)}
                          aria-current={active ? 'true' : undefined}
                          aria-describedby={description}
                        >
                          {release.name} · {release.namespace} · {release.version}
                        </ListRowLink>
                        <div>
                          <div className="line">
                            <b>{release.name}</b>
                            <span className="version">{release.version}</span>
                          </div>
                          <p>
                            {release.namespace}
                            {release.namespace === bundledNamespace && ' · Bundled'}
                          </p>
                          <div id={description}>
                            {hosts.length > 0 && (
                              <p>
                                {installedOnly ? 'Saved sites' : 'Requested sites'} · {hosts.join(', ')}
                                {moreSites > 0 && ' + ' + moreSites}
                              </p>
                            )}
                            {current && (
                              <p>
                                {!installedOnly &&
                                  (release === current ? 'Installed · ' : `Installed ${current.version} · `)}
                                {status?.label}
                              </p>
                            )}
                            {update && release === current && <strong>Update to {update.version} available</strong>}
                            {update && release === update && <strong>Update available</strong>}
                            {release !== current && newest && release !== newest && (
                              <strong>Latest {newest.version}</strong>
                            )}
                          </div>
                        </div>
                      </ListRow>
                    );
                  })}
                </ul>
                {!rows.length &&
                  (emptyInstalled ? (
                    <div>
                      <p>No installed scripts yet.</p>
                      <a className="link ui-touch-target" href="#catalogue">
                        Browse the catalogue
                      </a>
                    </div>
                  ) : (
                    <div>
                      <p role="status">
                        {scope === 'updates' && !filter.trim()
                          ? 'No updates in your catalogue.'
                          : 'No matching scripts.'}
                      </p>
                      <Button
                        variant="outline"
                        className="ui-control"
                        onClick={() => {
                          refine('', 'all');
                          list.current?.querySelector('input')?.focus();
                        }}
                      >
                        Clear filters
                      </Button>
                    </div>
                  ))}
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
                  result={chosen === saved ? outcome : undefined}
                  inbox={inbox}
                  outside={!!outside}
                  retry={() => refresh(chosen)}
                  clearSearch={() => {
                    setInstalledSearch('');
                    setInstalledScope('all');
                  }}
                  submit={(edit) => void run(() => apply(edit))}
                  edit={openEditor}
                />
              ) : (
                detail && (
                  <div className="empty">
                    <p>This release is no longer in {title}.</p>
                    <a className="link ui-touch-target" href={'#' + page}>
                      Show {title}
                    </a>
                  </div>
                )
              )}
            </div>
          )
        )}
      </main>
      {pending && (
        <DraftDecision
          action={pending}
          origin={draft?.origin}
          missing={typeof pending === 'object' && !state?.book.releases.some((row) => sameSource(row, pending))}
          cancel={() => {
            setPending(undefined);
            if (page !== 'editor') navigate('#editor');
          }}
          confirm={() => reset(pending)}
        />
      )}
    </>
  );
}

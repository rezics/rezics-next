import { Community } from './community';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CircleCheck, CodeXml, FileUp, Plus, RefreshCw } from 'lucide-react';
import type { Request } from '@rezics/browser-sdk';
import { LoadingFeedbackProvider, useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { type ManagerCommand, type ManagerState, type Edit } from './catalogue';
import { bundledNamespace, fileLimit, latest, readRelease, sameRelease, starter, type Release } from './release';
import { Review, href } from './review';
import { Editor, Guide, Inbox } from './tools';
import './styles.css';

const pages = ['catalogue', 'community', 'installed', 'requests', 'sdk'];
const here = () => location.hash || '#catalogue';

async function command(payload: ManagerCommand): Promise<ManagerState> {
  const reply = await chrome.runtime.sendMessage(payload);
  if (!reply?.ok) throw new Error(reply?.error || 'Reopen Scripts and try again.');
  return reply.value;
}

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
      const status =
        entry && entry.enabled ? (!state.available || state.failed.includes(id) ? 'Paused' : 'Enabled') : 'Disabled';
      return [{ release, status: entry ? status : undefined, update: current && current !== newest }];
    })
    .sort((a, b) => a.release.name.localeCompare(b.release.name));
}

function App() {
  const [state, setState] = useState<ManagerState>();
  const [inbox, setInbox] = useState<Request[]>([]);
  const [path, setPath] = useState(here);
  const [filter, setFilter] = useState('');
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const page = path.slice(1).split('/')[0] || 'catalogue';
  useLoadingFeedback(busy);

  async function run(operation: () => Promise<void>) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await operation();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not finish this action.');
    } finally {
      setBusy(false);
    }
  }
  function refresh() {
    void run(async () => setState(await command({ type: 'load' })));
  }

  useEffect(() => {
    refresh();
    const change = () => {
      setPath(here());
      setError('');
      window.scrollTo(0, 0);
    };
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes.inbox) setInbox((changes.inbox.newValue as Request[] | undefined) ?? []);
      if (area === 'local' && changes.catalogue) {
        void command({ type: 'load' }).then(setState, () => setError('Refresh to check site access.'));
      }
    };
    window.addEventListener('hashchange', change);
    chrome.storage.onChanged.addListener(changed);
    void chrome.storage.session.get<{ inbox?: Request[] }>('inbox').then((data) => setInbox(data.inbox ?? []));
    return () => {
      window.removeEventListener('hashchange', change);
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);
  useEffect(() => {
    if (draft === undefined) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);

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
    location.hash = 'editor';
  }

  async function apply(edit: Edit, savingDraft = false) {
    if (!state) return;
    if (edit.type === 'apply') {
      const previous = state.book.installed.find((entry) => entry.packageId === edit.release.packageId);
      const origins = edit.sites.filter((site) => !previous?.sites.includes(site));
      if (origins.length && !(await chrome.permissions.request({ origins })))
        throw new Error('Site access was declined. The installed version is unchanged.');
    }
    const next = await command({ type: 'edit', revision: state.book.revision, edit });
    setState(next);
    if (edit.type === 'save') {
      if (savingDraft) setDraft(undefined);
      setFilter('');
      location.hash = href('catalogue', readRelease(edit.source));
      setNotice('Saved in your catalogue. Review site access before installing.');
    } else {
      if (edit.type === 'delete' || edit.type === 'uninstall') location.hash = 'catalogue';
      setNotice(
        edit.type === 'delete'
          ? 'Release deleted.'
          : 'Access updated. Reload open pages for the change to take effect.',
      );
    }
  }

  function importFile(input: File) {
    void run(async () => {
      if (input.size > fileLimit) throw new Error('Choose a script up to 64 KiB.');
      const source = new TextDecoder('utf-8', { fatal: true }).decode(await input.arrayBuffer());
      await apply({ type: 'save', source });
    });
  }

  const rows = state ? catalogue(state, page, filter) : [];
  const exact = state?.book.releases.find((release) => href(page, release) === path);
  const chosen = exact && rows.some((row) => row.release.packageId === exact.packageId) ? exact : rows[0]?.release;
  return (
    <>
      <header className="mast">
        <div className="frame">
          <a className="brand" href="#catalogue">
            <img src="./mark.png" alt="" width="28" height="28" />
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
            <Input
              type="file"
              ref={file}
              hidden
              aria-label="User script file"
              accept=".user.js,.js"
              onChange={(event) => {
                const input = event.target.files?.[0];
                event.target.value = '';
                if (input) importFile(input);
              }}
            />
            <Button size="sm" disabled={!state || busy} variant="outline" onClick={() => file.current?.click()}>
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
        {(error || (state && (!state.available || state.failed.length > 0))) && (
          <div className="notice line" role="alert">
            <div>
              {error && <p>{error}</p>}
              {state && !state.available && (
                <p>
                  Open Chrome Extensions, select Details for REZICS Scripts and turn on Allow User Scripts. Reload the
                  extension if it stays paused.
                </p>
              )}
              {state?.failed.length ? (
                <p>Could not start {state.failed.join(', ')}. Check site permissions and retry.</p>
              ) : null}
            </div>
            <Button variant="outline" size="sm" disabled={busy} onClick={refresh}>
              <RefreshCw />
              Retry
            </Button>
          </div>
        )}
        {notice && (
          <div className="success tools" role="status">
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
                location.hash = 'catalogue';
              }}
            >
              Discard draft
            </Button>
          </div>
        ) : (
          state && (
            <div className="browser">
              <aside>
                <div className="line">
                  <h1>{page === 'installed' ? 'Installed' : 'Catalogue'}</h1>
                  <Button variant="ghost" size="icon-sm" aria-label="Refresh access" disabled={busy} onClick={refresh}>
                    <RefreshCw />
                  </Button>
                </div>
                <Input
                  aria-label="Search scripts"
                  placeholder="Search scripts or sites"
                  type="search"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                />
                <ul>
                  {rows.map(({ release, status, update }) => {
                    const active = release.packageId === chosen?.packageId;
                    return (
                      <ListRow key={release.packageId} forceOverlay={active}>
                        <ListRowLink href={href(page, release)} aria-current={active ? 'true' : undefined}>
                          {release.name}
                        </ListRowLink>
                        <CodeXml size={18} />
                        <div>
                          <b>{release.name}</b>
                          <p>
                            {release.version} ·{' '}
                            {status ?? (release.namespace === bundledNamespace ? 'Bundled' : 'Local file')}
                          </p>
                          {update && <strong>Update available</strong>}
                        </div>
                      </ListRow>
                    );
                  })}
                </ul>
                {!rows.length && <p>{filter ? 'No matches.' : 'No installed scripts yet.'}</p>}
              </aside>
              {chosen ? (
                <Review
                  key={JSON.stringify([chosen.packageId, chosen.version, state.book.revision])}
                  state={state}
                  release={chosen}
                  busy={busy}
                  submit={(edit) => void run(() => apply(edit))}
                  edit={openEditor}
                />
              ) : (
                <div className="empty">
                  {filter ? (
                    <Button variant="outline" onClick={() => setFilter('')}>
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

createRoot(document.getElementById('root')!).render(
  <LoadingFeedbackProvider label="Updating scripts">
    <App />
  </LoadingFeedbackProvider>,
);

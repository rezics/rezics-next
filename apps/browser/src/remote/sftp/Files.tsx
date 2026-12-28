import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  Download,
  File as FileIcon,
  Folder,
  FolderPlus,
  House,
  Link2,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { RemoteError, type PaneProps } from '../host';
import { ConnectionEnded, type Directory, type Entry, type FilePort, FileSession, type FolderChange } from './session';
import { download, upload } from './transfers';
import { FileReminders } from './reviews';
import './files.css';

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
function bytes(value: number) {
  const index = Math.min(5, Math.floor(Math.log2(value || 1) / 10));
  const unit = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'][index];
  return (value / 1024 ** index).toFixed(index ? 1 : 0) + ' ' + unit;
}

type Transfer = { name: string; total: number; value: number; controller: AbortController };

type FilePane = Omit<PaneProps, 'host'> & { host: FilePort };
// READDIR only moves forward. Keep the last pair for comparing adjacent pages.
type Pages = {
  latest: Directory;
  previous?: Directory;
  back?: boolean;
  expired?: boolean;
  scrollTop?: number;
  adjacentTop?: number;
};

export default function Files({ host: port, ended, reviews }: FilePane) {
  const host = useMemo(() => new FileSession(port), [port]);
  const [pages, setPages] = useState<Pages>();
  const directory = pages?.back ? pages.previous : pages?.latest;
  const listRegion = useRef<HTMLDivElement>(null);
  const [address, setAddress] = useState('.');
  const [busy, setBusy] = useState('Connecting…');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [transfer, setTransfer] = useState<Transfer>();
  const [ready, setReady] = useState<{ name: string; blob: Blob }>();
  const { remember } = reviews;
  const [stale, setStale] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const path = directory?.path ?? '.';
  const editingPath = path !== address;

  async function run(label: string, action: () => Promise<void>, success = '') {
    setBusy(label);
    setNotice('');
    setError('');
    try {
      await action();
      setNotice(success);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') setNotice('Canceled.');
      else setError(reason instanceof RemoteError ? reason.message : 'Check the local file and try again.');
    } finally {
      setTransfer(undefined);
      setBusy('');
    }
  }

  async function list(location: string, after?: Directory) {
    try {
      const response = await host.file(
        after?.next ? { type: 'listMore', cursor: after.next } : { type: 'list', path: location },
      );
      if (
        response.type !== 'entries' ||
        response.page !== (after?.page ?? 0) + 1 ||
        (after && (response.path !== location || response.next === after.next))
      )
        throw new RemoteError('Could not read this folder.');
      response.items.sort(
        (a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || names.compare(a.name, b.name),
      );
      setStale(false);
      setPages({ latest: response, previous: after, adjacentTop: listRegion.current?.scrollTop });
      setAddress(response.path);
    } catch (error) {
      // A failed read can have advanced or closed the handle. Never replay it.
      setPages((current) => (current?.latest.next ? { ...current, expired: true } : current));
      throw error;
    }
  }

  useEffect(() => {
    if (!directory || !listRegion.current) return;
    listRegion.current.scrollTop = pages?.scrollTop ?? 0;
    listRegion.current.focus({ preventScroll: true });
  }, [directory, pages?.scrollTop]);

  function comparePages() {
    if (!pages?.previous) return;
    setPages({ ...pages, back: !pages.back, scrollTop: pages.adjacentTop, adjacentTop: listRegion.current?.scrollTop });
  }

  function go(location: string) {
    void run('Opening folder…', () => list(location));
  }

  useEffect(() => {
    host.start(
      () => go('.'),
      (item) => {
        setStale(true);
        remember(item);
      },
    );
  }, [host, remember]);

  // A server acknowledgement and the subsequent directory read are independent.
  async function refreshAfter(change: FolderChange | { type: 'upload'; name: string }) {
    try {
      await list(path);
    } catch (error) {
      setStale(true);
      remember({ folder: path, change, confirmed: true });
      throw error;
    }
  }

  async function changeFolder(change: FolderChange) {
    try {
      const reply = await host.file(change);
      if (reply.type !== 'done') throw new ConnectionEnded('No confirmation from the server.');
    } catch (error) {
      if (error instanceof ConnectionEnded) {
        setStale(true);
        remember({ folder: path, change, confirmed: false });
      }
      throw error;
    }
    await refreshAfter(change);
  }

  function createFolder() {
    const name = window.prompt('New folder name');
    if (!name) return;
    void run('Creating folder…', () => changeFolder({ type: 'mkdir', name }), 'Folder created.');
  }

  function rename(entry: Entry) {
    const to = window.prompt('Rename to', entry.name);
    if (!to || to === entry.name) return;
    void run('Renaming…', () => changeFolder({ type: 'rename', name: entry.name, to }), 'Renamed.');
  }

  function remove(entry: Entry) {
    const question = 'Permanently delete “' + entry.name + '” from ' + path + '? This cannot be undone.';
    if (!window.confirm(question)) return;
    void run(
      'Deleting…',
      () => changeFolder({ type: 'delete', name: entry.name, directory: entry.kind === 'folder' }),
      'Deleted.',
    );
  }

  function transferFile(file: File | Entry) {
    const { name, size } = file;
    if (size === null) return;
    const controller = new AbortController();
    const update = (value: number) => setTransfer({ name, value, total: size, controller });
    update(0);
    if (file instanceof File) {
      void run(
        'Uploading…',
        async () => {
          await upload(host, file, controller.signal, update);
          setTransfer(undefined);
          await refreshAfter({ type: 'upload', name });
        },
        'Uploaded ' + name,
      );
    } else {
      void run('Receiving…', async () => {
        try {
          const blob = await download(host, { name, size }, controller.signal, update);
          setReady({ name, blob });
        } catch (error) {
          if (!controller.signal.aborted) {
            setStale(true);
            remember({ folder: path, name, size, modified: file.modified });
          }
          throw error;
        }
      });
    }
  }

  if (ended && !directory && !reviews.pending.length)
    return <p className="remote-notice">Check your username and SSH agent before reconnecting.</p>;

  const visible = stale ? undefined : directory;
  const unavailable = !visible && !!error && !ended;
  const paged = visible && (visible.page > 1 || !!visible.next);
  const count = visible?.items.length === 1 ? '1 item' : (visible?.items.length ?? 0).toLocaleString() + ' items';
  return (
    <div className="remote-files">
      <FileReminders
        reviews={reviews}
        directory={ended ? undefined : visible}
        openFolder={ended ? undefined : go}
        busy={!!busy || editingPath || !!ready}
      />
      {ready && (
        <div className="remote-status" role="status">
          <span>Ready to save</span>
          <bdi>{ready.name}</bdi>
          <span>{bytes(ready.blob.size)}</span>
          <Button
            size="sm"
            onClick={() => {
              const link = document.createElement('a');
              link.href = URL.createObjectURL(ready.blob);
              link.download = ready.name.replace(/[\\/:*?"<>|]/g, '_');
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
              setReady(undefined);
              setNotice('Check Downloads for progress.');
            }}
          >
            Save file
          </Button>
          <Button size="sm" variant="outline" onClick={() => setReady(undefined)}>
            Discard
          </Button>
        </div>
      )}
      <fieldset disabled={Boolean(busy) || ended || !!ready}>
        <div className="remote-tools">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              go(address);
            }}
          >
            <Button
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              type="button"
              title="Home folder"
              aria-label="Home folder"
              onClick={() => go('.')}
            >
              <House />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              type="button"
              title="Parent folder"
              aria-label="Parent folder"
              disabled={!directory || path === '/'}
              onClick={() => go(path.slice(0, path.lastIndexOf('/')) || '/')}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              type="button"
              title="Refresh"
              aria-label="Refresh"
              onClick={() => go(path)}
            >
              <RefreshCw />
            </Button>
            <Input
              value={address}
              required
              aria-label="Absolute remote path"
              spellCheck={false}
              autoComplete="off"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setAddress(path);
              }}
              onChange={(event) => setAddress(event.target.value)}
            />
            <Button type="submit" variant="outline" className="ui-control">
              Go
            </Button>
          </form>
          <Button variant="outline" className="ui-control" disabled={!visible || editingPath} onClick={createFolder}>
            <FolderPlus />
            New folder
          </Button>
          <input
            hidden
            type="file"
            ref={input}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) transferFile(file);
            }}
          />
          <Button className="ui-control" disabled={!visible || editingPath} onClick={() => input.current?.click()}>
            <Upload />
            Upload
          </Button>
        </div>

        {paged && visible && pages && (
          <nav className="remote-pages" aria-label="Folder pages">
            <span role="status">
              Page {visible.page} · {count}
            </span>
            {!pages.expired && (visible.page > 2 || (pages.back && visible.page > 1)) && (
              <Button
                className="ui-touch-target"
                variant="ghost"
                size="icon-sm"
                aria-label="First files"
                title="First files"
                disabled={editingPath}
                onClick={() => go(path)}
              >
                <ChevronsLeft />
              </Button>
            )}
            {pages.previous && !pages.back && (
              <Button
                className="ui-touch-target"
                variant="outline"
                size="icon-sm"
                aria-label="Previous files"
                title="Previous files"
                disabled={editingPath}
                onClick={comparePages}
              >
                <ChevronLeft />
              </Button>
            )}
            {pages.back || (visible.next && !pages.expired) ? (
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                disabled={editingPath}
                onClick={() =>
                  pages.back ? comparePages() : void run('Reading more files…', () => list(path, visible))
                }
              >
                Next files <ChevronRight />
              </Button>
            ) : pages.expired ? (
              <Button
                variant="outline"
                size="sm"
                className="ui-control-sm"
                disabled={editingPath}
                onClick={() => go(path)}
              >
                Refresh to restart
              </Button>
            ) : null}
          </nav>
        )}
        <div className="remote-list" ref={listRegion} role="region" aria-label="Folder entries" tabIndex={-1}>
          {unavailable && (
            <p role="alert">
              {error}{' '}
              {directory
                ? 'Refresh this folder or open another path.'
                : 'Enter another absolute path above or disconnect to check the account.'}
            </p>
          )}
          <table hidden={!visible}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Size</th>
                <th>Modified</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visible?.items.map((entry) => {
                const { name, kind, size, modified } = entry;
                const Icon = kind === 'folder' ? Folder : kind === 'link' ? Link2 : FileIcon;
                const label = (
                  <>
                    <Icon aria-label={kind} />
                    <bdi>{name}</bdi>
                  </>
                );
                return (
                  <tr key={name}>
                    <td>
                      {kind === 'folder' ? (
                        <Button
                          variant="ghost"
                          className="ui-control-sm"
                          size="sm"
                          onClick={() => go((path === '/' ? '' : path) + '/' + name)}
                        >
                          {label}
                        </Button>
                      ) : (
                        <span>{label}</span>
                      )}
                    </td>
                    <td>{size !== null && kind === 'file' ? bytes(size) : '—'}</td>
                    <td>{modified === null ? '—' : dates.format(modified * 1000)}</td>
                    <td>
                      {kind === 'file' && size !== null && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="ui-touch-target"
                          title="Download"
                          aria-label={'Download ' + name}
                          onClick={() => transferFile(entry)}
                        >
                          <Download />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="ui-touch-target"
                        disabled={editingPath}
                        title="Rename"
                        aria-label={'Rename ' + name}
                        onClick={() => rename(entry)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="destructive"
                        size="icon-sm"
                        className="ui-touch-target"
                        disabled={editingPath}
                        title="Delete"
                        aria-label={'Delete ' + name}
                        onClick={() => remove(entry)}
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible && !visible.items.length && (
            <p>{paged || visible.skipped ? 'No visible items on this page.' : 'This folder is empty.'}</p>
          )}
          {visible?.skipped && <p>Unsupported names are hidden.</p>}
        </div>
      </fieldset>
      {!ready && !ended && !unavailable && (!paged || error || busy || notice || editingPath) && (
        <div className="remote-status" role="status">
          {error ? (
            <span className="remote-error">{error}</span>
          ) : (
            busy ||
            (editingPath ? 'Select Go to open this path or Escape to restore the current folder.' : notice || count)
          )}
          {transfer && (
            <>
              <bdi>{transfer.name}</bdi>
              <progress value={transfer.value} max={transfer.total || 1} />
              <span>
                {bytes(transfer.value)} of {bytes(transfer.total)}
              </span>
              <Button variant="outline" className="ui-control" onClick={() => transfer.controller.abort()}>
                Cancel
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

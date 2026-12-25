import { RezicsMark } from '@rezics/ui/rezics-mark';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileText, Folder, FolderOpen, RefreshCw } from 'lucide-react';
import { LocalEditor, canPick } from './LocalEditor';
import { errorText, getHandle, isLocal, useLibrary, type Local } from './library';

type Entry = FileSystemHandleUnion;

function readFailure(error: unknown) {
  if (error instanceof DOMException && error.name === 'NotAllowedError')
    return 'Read access was interrupted. Reload to check access again.';
  if (error instanceof DOMException && error.name === 'NotFoundError')
    return 'This file or folder may have moved. Check its location and try again.';
  return errorText(error);
}

type Preview = { text: string; truncated: boolean } | { image: string } | { reason: string };

function formatSize(size: number) {
  if (size < 1024) return size + ' B';
  if (size < 1024 ** 2) return (size / 1024).toFixed(1) + ' KB';
  return (size / 1024 ** 2).toFixed(1) + ' MB';
}

export function FilePreview({ file, temporary }: { file: File; temporary?: boolean }) {
  const [preview, setPreview] = useState<Preview>();
  useEffect(() => {
    let current = true;
    setPreview(undefined);
    // Never navigate to a local blob. Even HTML, XML and SVG must remain inert.
    if (['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) {
      if (file.size > 32 * 1024 ** 2) {
        setPreview({ reason: 'Image previews are limited to 32 MB.' });
        return;
      }
      const image = URL.createObjectURL(file);
      setPreview({ image });
      return () => URL.revokeObjectURL(image);
    }
    const limit = 1024 ** 2;
    file
      .slice(0, limit)
      .arrayBuffer()
      .then((bytes) => {
        if (!current) return;
        try {
          const truncated = file.size > limit;
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: truncated });
          if (!text.includes('\0')) {
            setPreview({ text, truncated });
            return;
          }
        } catch {
          /* Binary or non-UTF-8. */
        }
        setPreview({ reason: 'No preview is available for this file type.' });
      })
      .catch((e) => {
        if (current) setPreview({ reason: temporary ? errorText(e) : readFailure(e) });
      });
    return () => {
      current = false;
    };
  }, [file, temporary]);

  return (
    <>
      <div className="section-head">
        {temporary && (
          <h2>
            <bdi>{file.name}</bdi>
          </h2>
        )}
        <small>{formatSize(file.size)}</small>
      </div>
      {!preview && <p role="status">Reading file…</p>}
      {preview &&
        ('text' in preview ? (
          <>
            {preview.truncated && <p>Showing the first 1 MB.</p>}
            {preview.text ? <pre>{preview.text}</pre> : <p>This file is empty.</p>}
          </>
        ) : 'image' in preview ? (
          <img
            className="image-preview"
            src={preview.image}
            alt={file.name}
            onError={() => setPreview({ reason: 'Unable to display this image.' })}
          />
        ) : (
          <p>{preview.reason}</p>
        ))}
    </>
  );
}

type Navigation = { open: (entry: Entry) => void; selected?: string };

function Directory({ folder, open, selected }: Navigation & { folder: FileSystemDirectoryHandle }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const previous = useRef<HTMLButtonElement>(null);
  const [limit, setLimit] = useState(250);
  useEffect(() => {
    let current = true;
    async function list() {
      const entries = [];
      for await (const entry of folder.values()) {
        if (!current) return;
        entries.push(entry);
      }
      const compare = new Intl.Collator(undefined, { numeric: true });
      entries.sort((a, b) => a.kind.localeCompare(b.kind) || compare.compare(a.name, b.name));
      if (current) {
        if (selected) {
          const index = entries.findIndex((entry) => entry.name === selected);
          setLimit(Math.max(250, Math.ceil((index + 1) / 250) * 250));
        }
        setEntries(entries);
      }
    }
    list()
      .catch((e) => {
        if (current) setError(readFailure(e));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [folder, selected]);
  useEffect(() => {
    if (!loading && selected) previous.current?.focus();
  }, [loading, selected]);
  if (loading) return <p role="status">Reading folder…</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!entries.length) return <p className="empty">This folder is empty.</p>;
  return (
    <>
      <ul className="rows">
        {entries.slice(0, limit).map((entry) => (
          <ListRow key={entry.name}>
            <Button
              variant="ghost"
              className="row-main min-h-11"
              ref={entry.name === selected ? previous : undefined}
              onClick={() => open(entry)}
            >
              {entry.kind === 'directory' ? <Folder /> : <FileText />}
              <span className="sr-only">{entry.kind === 'directory' ? 'Folder' : 'File'}</span>
              <bdi>{entry.name}</bdi>
            </Button>
          </ListRow>
        ))}
      </ul>
      {entries.length > limit && (
        <Button variant="outline" className="ui-control" onClick={() => setLimit(limit + 250)}>
          Show more
        </Button>
      )}
    </>
  );
}

function Reader({ entry, ...navigation }: Navigation & { entry: Entry }) {
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (entry.kind === 'file')
      entry
        .getFile()
        .then(setFile)
        .catch((e) => setError(readFailure(e)));
  }, [entry]);
  if (error) return <p role="alert">{error}</p>;
  if (entry.kind === 'directory') return <Directory folder={entry} {...navigation} />;
  return file ? <FilePreview file={file} /> : <p role="status">Opening file…</p>;
}

export function LocalTab({ item: initial, spaceId, review }: { item?: Local; spaceId?: string; review?: boolean }) {
  const [linked, setItem] = useState(initial);
  const { library } = useLibrary();
  const latest = library?.spaces.find((space) => space.id === spaceId)?.items.find((link) => link.id === linked?.id);
  const item = latest && isLocal(latest) ? latest : linked;
  const [editing, edit] = useState<Local>();
  useEffect(() => {
    if (item) document.title = item.name + ' · REZICS Browser';
  }, [item]);
  const [path, setPath] = useState<Entry[]>([]);
  const [selected, setSelected] = useState<string>();
  const [temporary, setTemporary] = useState<File>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [access, setAccess] = useState<'review' | 'checking' | 'prompt' | 'granted'>(review ? 'review' : 'checking');
  const heading = useRef<HTMLHeadingElement>(null);
  const current = path.at(-1);
  const parent = path.at(-2);

  useEffect(() => {
    if (!item || access !== 'checking') return;
    const id = item.id;
    let active = true;
    async function check() {
      const root = path[0] ?? (await getHandle(id));
      const permission = await root.queryPermission({ mode: 'read' });
      if (!active) return;
      if (!path.length) setPath([root]);
      setAccess(permission === 'granted' ? 'granted' : 'prompt');
    }
    check().catch((e) => {
      if (active) setError(errorText(e));
    });
    return () => {
      active = false;
    };
  }, [item, path, revision, access]);

  function navigate(next: Entry) {
    setSelected(undefined);
    setPath([...path, next]);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (current && access === 'granted') heading.current?.focus();
  }, [current, access]);

  return (
    <main className="viewer">
      <header className="section-head">
        <a className="inline-flex min-h-11 items-center gap-2 font-semibold" href="./index.html?section=files">
          <RezicsMark product="browser" />
          <span className="text-start">
            Workspace files<small className="block">Read only</small>
          </span>
        </a>
        {item && access !== 'prompt' && access !== 'review' && (
          <Button
            variant="ghost"
            className="ui-control ms-auto"
            onClick={() => {
              setError('');
              setAccess('checking');
              setRevision(revision + 1);
            }}
          >
            <RefreshCw />
            Reload
          </Button>
        )}
      </header>
      {parent && (
        <Button
          variant="outline"
          className="ui-control max-w-full"
          onClick={() => {
            setSelected(current?.name);
            setPath(path.slice(0, -1));
            setError('');
          }}
        >
          <ArrowLeft />
          <span className="truncate">
            Back to <bdi>{parent.name}</bdi>
          </span>
        </Button>
      )}
      <h1 ref={heading} tabIndex={-1} className="text-lg outline-none">
        <bdi>{access === 'prompt' ? path[0].name : current?.name || item?.name || 'Local file'}</bdi>
      </h1>
      {item && access === 'review' && (
        <>
          <p>
            Open this {item.kind === 'directory' ? 'folder' : 'file'} to check read access. Your browser may ask for
            permission.
          </p>
          <Button className="ui-control" onClick={() => setAccess('checking')}>
            <FolderOpen />
            {item.kind === 'directory' ? 'Open folder' : 'Open file'}
          </Button>
        </>
      )}
      {item && !parent && access !== 'review' && (
        <div className="my-3 flex flex-wrap items-center gap-3">
          {current && current.name !== item.name && (
            <small>
              Saved as <bdi>{item.name}</bdi>
            </small>
          )}
          {spaceId && latest && canPick(item) && (
            <Button className="ui-control" variant="outline" onClick={() => edit(item)}>
              Edit saved link
            </Button>
          )}
        </div>
      )}
      {editing && item && spaceId && (
        <LocalEditor
          item={editing}
          currentName={latest?.name}
          spaceId={spaceId}
          close={() => edit(undefined)}
          saved={(next, handle) => {
            setItem(next);
            if (!handle) return;
            history.replaceState(null, '', '#item=' + next.id);
            setError('');
            setPath([handle]);
            setSelected(undefined);
            setAccess('checking');
            setRevision(revision + 1);
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {item && access === 'checking' && !error && <p role="status">Checking read access…</p>}
      {access === 'prompt' && (
        <>
          <p>
            Allow REZICS to read this {item?.kind === 'directory' ? 'folder and its contents' : 'file'} to preview it
            here.
          </p>
          <Button
            className="ui-control"
            onClick={async () => {
              setError('');
              try {
                if ((await path[0].requestPermission({ mode: 'read' })) !== 'granted')
                  throw new Error('Read access declined. Select Allow read access to try again.');
                setAccess('granted');
              } catch (e) {
                setError(errorText(e));
              }
            }}
          >
            <FolderOpen />
            Allow read access
          </Button>
        </>
      )}
      {!item && (
        <>
          <p>Select a file to preview in this tab. Your browser cannot save file links.</p>
          <Input type="file" aria-label="Choose file" onChange={(e) => setTemporary(e.currentTarget.files?.[0])} />
          {temporary && <FilePreview file={temporary} temporary />}
        </>
      )}
      {current && access === 'granted' && (
        <Reader key={path.length + ':' + revision} entry={current} open={navigate} selected={selected} />
      )}
    </main>
  );
}

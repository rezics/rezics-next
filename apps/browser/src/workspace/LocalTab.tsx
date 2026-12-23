import { RezicsMark } from '@rezics/ui/rezics-mark';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useState } from 'react';
import { ArrowLeft, FileText, Folder, FolderOpen, RefreshCw } from 'lucide-react';
import { errorText, getHandle, type Local } from './library';

type Entry = FileSystemHandleUnion;
type Preview = { text: string; truncated: boolean } | { image: string } | { reason: string };

function formatSize(size: number) {
  if (size < 1024) return size + ' B';
  if (size < 1024 ** 2) return (size / 1024).toFixed(1) + ' KB';
  return (size / 1024 ** 2).toFixed(1) + ' MB';
}

function FilePreview({ file }: { file: File }) {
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
        if (current) setPreview({ reason: errorText(e) });
      });
    return () => {
      current = false;
    };
  }, [file]);

  return (
    <>
      <div className="section-head">
        <h2>
          <bdi>{file.name}</bdi>
        </h2>
        <small>{formatSize(file.size)}</small>
      </div>
      {preview &&
        ('text' in preview ? (
          <>
            {preview.truncated && <p>Showing the first 1 MB.</p>}
            <pre>{preview.text}</pre>
          </>
        ) : 'image' in preview ? (
          <img className="image-preview" src={preview.image} alt={file.name} />
        ) : (
          <p>{preview.reason}</p>
        ))}
    </>
  );
}

function Directory({ folder, open }: { folder: FileSystemDirectoryHandle; open: (entry: Entry) => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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
      if (current) setEntries(entries);
    }
    list()
      .catch((e) => {
        if (current) setError(errorText(e));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [folder]);
  if (loading) return <p role="status">Reading folder…</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!entries.length) return <p className="empty">This folder is empty.</p>;
  return (
    <>
      <ul className="rows">
        {entries.slice(0, limit).map((entry) => (
          <ListRow key={entry.name}>
            <Button variant="ghost" className="row-main" onClick={() => open(entry)}>
              {entry.kind === 'directory' ? <Folder /> : <FileText />}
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

function Reader({ entry, open }: { entry: Entry; open: (entry: Entry) => void }) {
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (entry.kind === 'file')
      entry
        .getFile()
        .then(setFile)
        .catch((e) => setError(errorText(e)));
  }, [entry]);
  if (error) return <p role="alert">{error}</p>;
  if (entry.kind === 'directory') return <Directory folder={entry} open={open} />;
  return file && <FilePreview file={file} />;
}

export function LocalTab({ item }: { item?: Local }) {
  const [pending, setPending] = useState<Entry>();
  const [path, setPath] = useState<Entry[]>([]);
  const [temporary, setTemporary] = useState<File>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const current = path.at(-1);
  useEffect(() => {
    if (!item) return;
    getHandle(item.id)
      .then(async (handle) => {
        if ((await handle.queryPermission({ mode: 'read' })) === 'granted') setPath([handle]);
        else setPending(handle);
      })
      .catch((e) => setError(errorText(e)));
  }, [item]);

  return (
    <main className="viewer">
      <header className="section-head">
        <a className="inline-flex items-center gap-2 font-semibold" href="./index.html">
          <RezicsMark />
          Workspace
        </a>
        <small>Read only</small>
      </header>
      <h1>
        <bdi>{item?.name || 'Local file'}</bdi>
      </h1>
      {pending && (
        <Button
          className="ui-control"
          onClick={async () => {
            try {
              if ((await pending.requestPermission({ mode: 'read' })) !== 'granted')
                throw new Error('Read access was declined.');
              setPath([pending]);
              setPending(undefined);
              setError('');
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          <FolderOpen />
          Allow read access
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {!item && (
        <>
          <p>Select a file to preview in this tab. Your browser cannot save file links.</p>
          <Input type="file" aria-label="Choose file" onChange={(e) => setTemporary(e.currentTarget.files?.[0])} />
          {temporary && <FilePreview file={temporary} />}
        </>
      )}
      {current && (
        <>
          <div className="section-head">
            <div className="actions">
              {path.length > 1 && (
                <Button variant="outline" className="ui-control" onClick={() => setPath(path.slice(0, -1))}>
                  <ArrowLeft />
                  Back
                </Button>
              )}
              {current.kind === 'directory' && <bdi>{current.name}</bdi>}
            </div>
            <Button
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              aria-label="Reload"
              title="Reload"
              onClick={() => setRevision(revision + 1)}
            >
              <RefreshCw />
            </Button>
          </div>
          <Reader key={path.length + ':' + revision} entry={current} open={(entry) => setPath([...path, entry])} />
        </>
      )}
    </main>
  );
}

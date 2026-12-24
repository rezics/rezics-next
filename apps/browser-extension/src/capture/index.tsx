import { useEffect, useState } from 'react';
import type { CaptureMode, ClipTemplate } from '@rezics/web-clipper';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Bookmark, ChevronRight, FileText, RefreshCw, Search } from 'lucide-react';
import { Choice } from '../controls';
import { useCapture } from './services';
import { Editor } from './editor';
import { draft, type SavedClip } from './saved';
import { Subjects } from './subjects';
import { Templates } from './templates';
import './styles.css';

type View = 'new' | 'saved' | 'subjects';
type Props = {
  webOrigin: string;
  initialAction?: CaptureMode | 'saved' | 'subjects';
  initialClip?: SavedClip;
  tabId?: number;
};

const modes: Record<CaptureMode, string> = {
  selection: 'Selected passage',
  article: 'Article',
  citation: 'Citation only',
  template: 'Site template',
};

export function Capture({ webOrigin, initialAction = 'article', initialClip, tabId }: Props) {
  const { readPage } = useCapture();
  const destination = initialAction === 'saved' || initialAction === 'subjects';
  const [view, show] = useState<View>(destination ? initialAction : 'new');
  const [mode, setMode] = useState<CaptureMode>(destination ? 'article' : initialAction);
  const [current, open] = useState<SavedClip | undefined>(initialClip);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);

  async function preview(template?: ClipTemplate) {
    setBusy(true);
    fail('');
    try {
      const command = template ? { kind: 'template' as const, template } : mode === 'template' ? null : { kind: mode };
      if (!command) throw Error('Choose a site template first.');
      const reading = await readPage(command, tabId);
      open(draft(reading));
      window.scrollTo({ top: 0 });
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not read this page.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="clipper">
      <div hidden={!!current} className="stack">
        <nav className="row justify-between" aria-label="Clipper tools">
          {(['new', 'saved', 'subjects'] as const).map((id) => (
            <Button
              key={id}
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-pressed={view === id}
              onClick={() => {
                show(id);
                fail('');
              }}
            >
              {id === 'new' ? 'New clip' : id === 'saved' ? 'Saved' : 'Subjects'}
            </Button>
          ))}
        </nav>

        <section className="stack" hidden={view !== 'new'}>
          <h1>Clip this page</h1>
          <Choice
            label="Capture"
            value={mode}
            set={(next) => {
              setMode(next);
              fail('');
            }}
            options={modes}
          />
          {mode === 'template' ? (
            <Templates tabId={tabId} preview={preview} />
          ) : (
            <>
              <p>
                {mode === 'selection'
                  ? 'Select text in the page, then preview the passage and its citation.'
                  : mode === 'citation'
                    ? 'Review the title, author, source address and identifiers.'
                    : 'Preview the article and citation as Markdown. Save a local copy to read offline.'}
              </p>
              <Button disabled={busy} onClick={() => void preview()}>
                <FileText aria-hidden />
                {busy ? 'Reading…' : 'Preview clip'}
              </Button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <small>
            Connect reads the active page only when you request it. Use archive import for ChatGPT and Gemini.
          </small>
        </section>

        {view === 'saved' && <Saved editing={!!current} open={open} />}
        <section className="stack" hidden={view !== 'subjects'}>
          <h1>Find a Subject</h1>
          <Subjects webOrigin={webOrigin} />
        </section>
      </div>
      {current && (
        <Editor
          key={current.id}
          initial={current}
          webOrigin={webOrigin}
          close={() => {
            open(undefined);
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}

function Saved({ open, editing }: { editing: boolean; open: (item: SavedClip) => void }) {
  const { listClips, getClip } = useCapture();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [returnId, setReturnId] = useState('');
  const [version, refresh] = useState(0);
  const [start, setStart] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof listClips>>>();
  const [error, fail] = useState('');
  useEffect(() => {
    setResult(undefined);
    if (editing) return;
    let active = true;

    fail('');
    void listClips(query, start)
      .then((next) => {
        if (active) setResult(next);
      })
      .catch((error) => {
        if (active) fail(error.message);
      });
    return () => {
      active = false;
    };
  }, [editing, listClips, query, start, version]);
  useEffect(() => {
    if (result) setReturnId('');
  }, [result]);
  return (
    <section className="stack">
      <div className="row justify-between">
        <h1>On this device</h1>
        <Button size="icon-sm" variant="ghost" aria-label="Refresh saved clips" onClick={() => refresh(version + 1)}>
          <RefreshCw />
        </Button>
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search);
          setStart(0);
        }}
      >
        <Input
          type="search"
          aria-label="Search saved clips"
          placeholder="Title, passage, note or tag"
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            if (!e.currentTarget.value) {
              setQuery('');
              setStart(0);
            }
          }}
        />
        <Button type="submit" size="icon" aria-label="Search">
          <Search />
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading clips…</p>}
      {result && !result.entries.length && (
        <div className="box stack">
          <Bookmark aria-hidden />
          <p>
            {query
              ? 'No clips match this search.'
              : start
                ? 'End of saved clips.'
                : 'Save a passage or article to read it here offline.'}
          </p>
        </div>
      )}
      {result && (
        <div>
          {result.entries.map((item) => (
            <div key={item.id} className="listing">
              <Button
                variant="ghost"
                className="entry"
                autoFocus={returnId === item.id}
                onClick={() =>
                  void getClip(item.id)
                    .then((value) => {
                      setReturnId(item.id);
                      open(value);
                      window.scrollTo({ top: 0 });
                    })
                    .catch((error) => fail(error.message))
                }
              >
                <span className="min-w-0">
                  <strong dir="auto">{item.title.trim() || 'Untitled clip'}</strong>
                  {item.passage && <small>“{item.passage}”</small>}
                  <small>
                    {item.site} · {new Date(item.captured).toLocaleDateString()}
                    {item.tags && ' · ' + item.tags}
                  </small>
                </span>
                <ChevronRight aria-hidden />
              </Button>
            </div>
          ))}
        </div>
      )}
      {(start > 0 || result?.more) && (
        <div className="row justify-between">
          <Button variant="outline" size="sm" disabled={!start} onClick={() => setStart(start - 20)}>
            Previous
          </Button>
          <Button variant="outline" size="sm" disabled={!result?.more} onClick={() => setStart(start + 20)}>
            Next
          </Button>
        </div>
      )}
    </section>
  );
}

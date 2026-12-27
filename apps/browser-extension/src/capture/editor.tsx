import { Open, Reference } from './choice';
import { useLayoutEffect, useRef, useState } from 'react';
import { citation, markdown } from '@rezics/web-clipper';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import {
  ArrowLeft,
  ArrowUpRight,
  Check as Saved,
  Copy,
  Download,
  LocateFixed,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { useCapture } from './services';
import type { SavedClip } from './saved';
import { NewKnowledgeNote, Subjects } from './subjects';

type CopyKind = 'Markdown' | 'citation';

export function Editor({
  initial,
  webOrigin,
  close,
}: {
  initial: SavedClip;
  webOrigin: string;
  close: (saved?: SavedClip) => void;
}) {
  const { copy: copyText, download } = useConversations();
  const { updateClip, locate, share } = useCapture();
  const [saved, remember] = useState(initial);
  const [value, set] = useState(initial);
  const dirty = !value.revision || value !== saved;
  const backButton = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const [includeUrl, setIncludeUrl] = useState(!/[?#]/.test(initial.url));
  const [include, includeNote] = useState(false);
  const [confirm, ask] = useState<'discard' | 'delete'>();
  const [busy, setBusy] = useState(false);
  const [status, report] = useState('');
  const [manual, selectManually] = useState<CopyKind>();
  const [error, fail] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (manual && !busy) preview.current?.focus();
  }, [manual, busy]);

  function clearResult() {
    report('');
    selectManually(undefined);
  }
  function cancel() {
    ask(undefined);
    trigger.current?.focus();
  }
  function change(fields: Partial<SavedClip>) {
    ask(undefined);
    if (fields.note !== undefined && !fields.note.trim()) includeNote(false);
    set({ ...value, ...fields });
    clearResult();
  }
  async function run(task: () => Promise<string>) {
    ask(undefined);
    setBusy(true);
    fail('');
    clearResult();
    try {
      report(await task());
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const next = await updateClip(value);
    set(next);
    remember(next);
    requestAnimationFrame(() => backButton.current?.focus({ preventScroll: true }));
    return '';
  }

  // A query can identify a different page. Keep just the citation text when withholding the URL.
  const source = includeUrl ? value : { ...value, url: '' };
  const output = markdown(source, include ? value.note : '');
  function selectPreview(field: HTMLTextAreaElement) {
    if (manual !== 'citation') return field.select();
    const text = citation(source);
    const start = field.value.indexOf(text);
    field.setSelectionRange(start, start + text.length);
  }
  function copy(kind: CopyKind) {
    const text = kind === 'Markdown' ? output : citation(source);
    void run(async () => {
      try {
        await copyText(text);
      } catch {
        selectManually(kind);
        return '';
      }
      return kind === 'Markdown' ? 'Markdown copied.' : 'Citation copied.';
    });
  }

  function back() {
    close(value.revision ? value : undefined);
  }

  const subject = value.subjectId && (
    <>
      {value.subjectHint || 'Subject'}{' '}
      {(!value.subjectHint || value.subjectTie) && <Reference id={value.subjectId} label="Subject" />}
    </>
  );

  return (
    <div className="stack clip-editor">
      <header className="clip-status">
        <div className="row justify-between">
          <Button
            ref={backButton}
            autoFocus
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={(event) => {
              if (!dirty) return back();
              trigger.current = event.currentTarget;
              ask('discard');
            }}
          >
            <ArrowLeft aria-hidden />
            {value.revision ? 'Saved clips' : 'Back'}
          </Button>
          {dirty ? (
            <Button size="sm" disabled={busy || !value.title.trim()} onClick={() => void run(save)}>
              <Save aria-hidden />
              {value.revision ? 'Save changes' : 'Save on device'}
            </Button>
          ) : (
            <span className="clip-saved" role="status">
              <Saved size={16} aria-hidden />
              Saved on device
            </span>
          )}
        </div>
        {confirm && (
          <div
            className="notice stack"
            onKeyDown={(event) => {
              if (event.key === 'Escape') cancel();
            }}
          >
            <strong className="truncate" dir="auto">
              {value.title.trim() || 'Untitled clip'}
            </strong>
            <p>
              {confirm === 'delete'
                ? 'Delete this clip and annotation from this device?'
                : 'Leave and discard unsaved changes?'}
            </p>
            <div className="row">
              <Button autoFocus variant="outline" size="sm" onClick={cancel}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() =>
                  confirm === 'delete'
                    ? void run(async () => {
                        await updateClip(value, true);
                        back();
                        return '';
                      })
                    : back()
                }
              >
                {confirm === 'delete' ? 'Delete' : 'Discard'}
              </Button>
            </div>
          </div>
        )}
        {!value.title.trim() && !confirm && <p role="alert">Enter a title in Edit citation to save this clip.</p>}
        {error && !confirm && <div role="alert">{error}</div>}
        {manual && !confirm && <div role="alert">Clipboard unavailable. Copy the selected {manual} manually.</div>}
        {status && !confirm && <p role="status">{status}</p>}
      </header>
      <fieldset disabled={busy} className="stack">
        <div className="clip-source">
          <h1 dir="auto">{value.title.trim() || 'Untitled clip'}</h1>
          <small>{[value.site.trim(), value.author, value.published].filter(Boolean).join(' · ')}</small>
          <a href={value.url} dir="ltr" target="_blank" rel="noreferrer noopener">
            {value.url} <ArrowUpRight aria-label="Open source" />
          </a>
        </div>
        {value.quote && (
          <div>
            <blockquote className="clip-passage" dir="auto" tabIndex={0}>
              {value.quote.exact}
            </blockquote>
            <div className="row clip-find">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void run(async () => {
                    await locate(value.url, value.quote!);
                    return 'Passage selected in the current page.';
                  })
                }
              >
                <LocateFixed aria-hidden />
                Find passage
              </Button>
              <NativeDisclosure label="Surrounding text">
                <p>
                  {value.quote.prefix}{' '}
                  <mark>
                    {value.quote.exact.slice(0, 120)}
                    {value.quote.exact.length > 120 ? '…' : ''}
                  </mark>{' '}
                  {value.quote.suffix}
                </p>
                <small>Open Connect on the source tab to find the passage. Only matching text is selected.</small>
              </NativeDisclosure>
            </div>
          </div>
        )}
        {value.markdown && !value.quote && (
          <pre className="raw box" tabIndex={0}>
            {value.markdown}
          </pre>
        )}
        <div className="clip-sections">
          <NativeDisclosure label="Edit citation" open={!initial.title.trim() || undefined}>
            <div className="stack">
              <small>Clipped {new Date(value.captured).toLocaleDateString()}</small>
              {(['title', 'author', 'site', 'published'] as const).map((field) => (
                <label className="field" key={field}>
                  {{ title: 'Title', author: 'Author', site: 'Publication', published: 'Published' }[field]}
                  <Input
                    required={field === 'title'}
                    value={value[field]}
                    maxLength={512}
                    onChange={(e) => change({ [field]: e.currentTarget.value })}
                  />
                </label>
              ))}

              {value.title.trim() && (
                <Open href={'https://www.google.com/search?q=' + encodeURIComponent(value.title.trim().toWellFormed())}>
                  Google title
                </Open>
              )}
            </div>
          </NativeDisclosure>
          <NativeDisclosure
            label={value.subjectId ? 'Linked Subject' : 'Link a Subject'}
            onToggle={(event) => {
              if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' });
            }}
          >
            <Subjects
              webOrigin={webOrigin}
              clip={value}
              pendingLink={saved.subjectId !== value.subjectId}
              setId={(subjectId, subjectHint, subjectTie) => change({ subjectId, subjectHint, subjectTie })}
            />
          </NativeDisclosure>
          {subject && <small dir="auto">{subject}</small>}
          <NativeDisclosure
            label="Copy for Knowledge, share or download"
            onToggle={(event) => {
              if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' });
            }}
          >
            <div className="stack">
              <div onChange={clearResult}>
                <Check checked={includeUrl} set={setIncludeUrl}>
                  Include the source URL in the citation
                </Check>
                {value.note.trim() && (
                  <Check checked={include} set={includeNote}>
                    Include my annotation in Markdown
                  </Check>
                )}
                <small>Tags and surrounding text stay on this device.</small>
              </div>
              <label className="field">
                Markdown preview
                <Textarea
                  ref={preview}
                  className="max-h-64"
                  readOnly
                  value={output}
                  onFocus={(e) => selectPreview(e.currentTarget)}
                />
              </label>
              {subject && (
                <p>
                  Note for <bdi>{subject}</bdi>
                </p>
              )}
              <div className="row">
                <Button size="sm" onClick={() => copy('Markdown')}>
                  <Copy aria-hidden />
                  Copy Markdown
                </Button>
                <NewKnowledgeNote origin={webOrigin} id={value.subjectId} />
              </div>
              <p>Opening a note sends no clip. Sign in if needed, then paste and save on the website.</p>
              <div className="row">
                <Button variant="outline" size="sm" onClick={() => copy('citation')}>
                  <Copy aria-hidden />
                  Copy citation
                </Button>
                {share && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void run(async () => {
                        try {
                          await share({ title: value.title, text: output });
                        } catch (error) {
                          if (error instanceof DOMException && error.name === 'AbortError') return 'Share cancelled.';
                          throw Error('Sharing unavailable. Copy Markdown instead.');
                        }
                        return 'Sent to the selected app.';
                      })
                    }
                  >
                    <Share2 aria-hidden />
                    Share Markdown
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    download(
                      'clip-' + value.captured.slice(0, 10) + '.md',
                      new Blob([output], { type: 'text/markdown;charset=utf-8' }),
                    )
                  }
                >
                  <Download aria-hidden />
                  Save .md
                </Button>
              </div>
            </div>
          </NativeDisclosure>
        </div>
        <label className="field">
          Private annotation
          <Textarea
            rows={3}
            maxLength={32_768}
            value={value.note}
            placeholder="Add a thought or question…"
            onChange={(e) => change({ note: e.currentTarget.value })}
          />
        </label>
        <label className="field">
          Tags
          <Input
            maxLength={256}
            value={value.tags}
            placeholder="Research, books"
            onChange={(e) => change({ tags: e.currentTarget.value })}
          />
        </label>

        <small>Anyone using this browser profile can read saved clips, annotations and surrounding text.</small>
        {!!value.revision && (
          <Button
            variant="destructive"
            size="sm"
            onClick={(event) => {
              trigger.current = event.currentTarget;
              ask('delete');
            }}
          >
            <Trash2 aria-hidden />
            Delete local clip
          </Button>
        )}
      </fieldset>
    </div>
  );
}

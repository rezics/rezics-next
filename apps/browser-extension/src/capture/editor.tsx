import { useState } from 'react';
import { citation, markdown } from '@rezics/web-clipper';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, Copy, Download, LocateFixed, Save, Share2, Trash2 } from 'lucide-react';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { useCapture } from './services';
import type { SavedClip } from './saved';
import { Subjects, Open } from './subjects';

export function Editor({ initial, webOrigin, close }: { initial: SavedClip; webOrigin: string; close: () => void }) {
  const { copy: copyText, download } = useConversations();
  const { updateClip, locate, share } = useCapture();
  const [value, set] = useState(initial);
  const [dirty, edit] = useState(!value.revision);
  const [include, includeNote] = useState(false);
  const [confirm, ask] = useState<'discard' | 'delete'>();
  const [busy, setBusy] = useState(false);
  const [status, report] = useState('');
  const [error, fail] = useState('');
  function change(fields: Partial<SavedClip>) {
    ask(undefined);
    edit(true);
    set({ ...value, ...fields });
    report('');
  }
  async function run(task: () => Promise<string>) {
    ask(undefined);
    setBusy(true);
    fail('');
    report('');
    try {
      report(await task());
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    set(await updateClip(value));
    edit(false);
    return 'Saved on this device.';
  }

  function copy(text: string) {
    void run(async () => {
      try {
        await copyText(text);
      } catch {
        throw Error('Clipboard unavailable. Select the Markdown preview to copy it.');
      }
      return 'Copied to clipboard.';
    });
  }

  const output = markdown(value, include ? value.note : '');
  return (
    <div className="stack">
      <div className="row justify-between">
        <Button autoFocus variant="ghost" size="sm" disabled={busy} onClick={() => (dirty ? ask('discard') : close())}>
          <ArrowLeft aria-hidden />
          Back
        </Button>
        <Button size="sm" disabled={busy || !dirty || !value.title.trim()} onClick={() => void run(save)}>
          <Save aria-hidden />
          {value.revision ? (dirty ? 'Update clip' : 'Saved') : 'Save locally'}
        </Button>
      </div>
      {confirm && (
        <div className="notice stack">
          <p>
            {confirm === 'delete'
              ? 'Delete this clip and annotation from this device?'
              : 'Leave and discard unsaved changes?'}
          </p>
          <div className="row">
            <Button variant="outline" size="sm" onClick={() => ask(undefined)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() =>
                confirm === 'delete'
                  ? void run(async () => {
                      await updateClip(value, true);
                      close();
                      return '';
                    })
                  : close()
              }
            >
              {confirm === 'delete' ? 'Delete' : 'Discard'}
            </Button>
          </div>
        </div>
      )}
      <div className="clip-status">
        {!value.title.trim() && <p role="alert">Enter a title in Edit citation to save this clip.</p>}
        {error && <div role="alert">{error}</div>}
        {status && <p role="status">{status}</p>}
      </div>
      <fieldset disabled={busy} className="stack">
        <div>
          <h2 dir="auto">{value.title.trim() || 'Untitled clip'}</h2>
          <small>
            {value.site.trim() || new URL(value.url).host} · Clipped {new Date(value.captured).toLocaleDateString()}
          </small>
          {(value.author || value.published) && (
            <small>{[value.author, value.published].filter(Boolean).join(' · ')}</small>
          )}
        </div>
        {value.quote && <blockquote className="clip-passage">{value.quote.exact}</blockquote>}
        {value.markdown && !value.quote && (
          <pre className="raw box" tabIndex={0}>
            {value.markdown}
          </pre>
        )}
        <div className="stack">
          <div className="row">
            {value.quote && (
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
            )}
            <Open href={value.url}>Open source</Open>
          </div>
          <small>{value.url}</small>
          {value.quote && (
            <details>
              <summary>Compare surrounding text</summary>
              <p>
                {value.quote.prefix}{' '}
                <mark>
                  {value.quote.exact.slice(0, 120)}
                  {value.quote.exact.length > 120 ? '…' : ''}
                </mark>{' '}
                {value.quote.suffix}
              </p>
              <small>
                Open Connect on the source tab to find the passage. Only the matching text is selected on the page.
              </small>
            </details>
          )}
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
        <details>
          <summary>Edit citation</summary>
          <div className="stack">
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
          </div>
        </details>
        <div className="row">
          {!value.subjectId && <Open href={webOrigin + '/en/knowledge/new'}>New Knowledge note</Open>}
          {value.title.trim() && (
            <Open href={'https://www.google.com/search?q=' + encodeURIComponent(value.title.trim().toWellFormed())}>
              Google title
            </Open>
          )}
        </div>
        {value.note.trim() && (
          <Check checked={include} set={includeNote}>
            Include my annotation in Markdown
          </Check>
        )}
        <div className="row">
          <Button variant="outline" size="sm" onClick={() => copy(citation(value))}>
            <Copy aria-hidden />
            Copy citation
          </Button>
          <Button variant="outline" size="sm" onClick={() => copy(output)}>
            <Copy aria-hidden />
            Copy Markdown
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
        <details>
          <summary>Markdown preview</summary>
          <Textarea
            className="max-h-64"
            aria-label="Markdown preview"
            readOnly
            value={output}
            onFocus={(e) => e.currentTarget.select()}
          />
        </details>
        <details>
          <summary>
            {value.subjectId ? 'Open linked Subject' : 'Find a Subject'}
            {value.identifiers.length ? ' · ' + value.identifiers.length + ' clues' : ''}
          </summary>
          <Subjects webOrigin={webOrigin} clip={value} setId={(subjectId) => change({ subjectId })} />
        </details>
        <small>
          Saved clips, notes and nearby text stay in this browser profile. Anyone with access to it can read them.
        </small>
        {!!value.revision && (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              ask('delete');
              window.scrollTo({ top: 0 });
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

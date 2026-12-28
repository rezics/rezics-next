import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Copy, Download, Share2 } from 'lucide-react';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { useCapture } from './services';
import { hasQueryOrFragment, prepareClipExport, type ClipExportSource, type Inclusion } from './clip-export';
import { Open, Reference, NewKnowledgeNote } from './choice';

export function ClipOptions({ clip, include, change }: ClipExportSource & { change: (value: Inclusion) => void }) {
  return (
    <div className="clip-options">
      {!!clip.highlights?.length && (
        <small>Markdown omits highlight notes. Use Copy highlights in the reader to include them.</small>
      )}
      {clip.markdown && (
        <Check checked={include.body} set={(body) => change({ ...include, body })}>
          {clip.quote ? 'Include passage' : 'Include full text and embedded links'}
        </Check>
      )}
      <Check checked={include.url} set={(url) => change({ ...include, url })}>
        Include the source URL in the citation
      </Check>
      {hasQueryOrFragment(clip.url) && (
        <small>This address contains a query or fragment. Check it before including it.</small>
      )}
      {clip.note.trim() && (
        <Check checked={include.note} set={(note) => change({ ...include, note })}>
          Include my annotation in Markdown
        </Check>
      )}
    </div>
  );
}

type CopyKind = 'Markdown' | 'citation';
type Result = { output: string; status?: string; error?: string; manual?: CopyKind };

export function ExportPreview({
  sources,
  webOrigin,
  verify,
}: {
  sources: readonly ClipExportSource[];
  webOrigin: string;
  verify?: () => Promise<boolean>;
}) {
  const { copy, download } = useConversations();
  const { share } = useCapture();
  const [result, report] = useState<Result>();
  const [busy, wait] = useState(false);
  const preview = useRef<HTMLTextAreaElement>(null);
  // A changed choice cancels the pending action even if the same text is selected again.
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), [verify]);
  const { markdown: output, citation, subjectId } = prepareClipExport(sources);
  const first = sources[0]!.clip;
  const single = citation !== null;
  const status = result?.output === output ? result : undefined;

  function select(field: HTMLTextAreaElement) {
    if (status?.manual !== 'citation') return field.select();
    if (citation === null) return;
    const start = field.value.indexOf(citation);
    field.setSelectionRange(start, start + citation.length);
  }

  useLayoutEffect(() => {
    if (result && !status) report(undefined);
    if (!busy && status?.manual) {
      preview.current?.focus();
      if (preview.current) select(preview.current);
    }
  }, [busy, result, status]);

  async function run(action: 'share' | 'download' | CopyKind) {
    const attempt = new AbortController();
    pending.current = attempt;
    if (verify) document.addEventListener('visibilitychange', () => attempt.abort(), { signal: attempt.signal });
    async function approved() {
      if (!verify) return true;
      if (attempt.signal.aborted || !(await verify())) return false;
      const field = preview.current;
      return !attempt.signal.aborted && !document.hidden && field?.value === output && !field.closest('[hidden]');
    }
    wait(true);
    report(undefined);
    try {
      if (verify && !(await approved())) return;
      if (action === 'download') {
        download(
          single ? 'clip-' + first.captured.slice(0, 10) + '.md' : 'clips.md',
          new Blob([output], { type: 'text/markdown;charset=utf-8' }),
        );
      } else if (action === 'share') {
        await share!({ title: single ? first.title : 'Research clips', text: output });
        report({ output, status: 'Sent to the selected app.' });
      } else {
        const text = action === 'Markdown' ? output : citation;
        if (text === null) return;
        try {
          await copy(text);
        } catch {
          // Permission prompts can outlive the selection or the saved annotation.
          if (!verify || (await approved())) report({ output, manual: action });
          return;
        }
        report({ output, status: action === 'Markdown' ? 'Markdown copied.' : 'Citation copied.' });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') report({ output, status: 'Cancelled.' });
      else report({ output, error: 'Could not ' + action + '. Copy Markdown instead.' });
    } finally {
      attempt.abort();
      pending.current = null;
      wait(false);
    }
  }

  return (
    <div className="stack clip-output">
      <label className="field">
        Markdown preview
        <Textarea ref={preview} readOnly value={output} onFocus={(e) => select(e.currentTarget)} />
      </label>
      {status?.manual && <div role="alert">Clipboard unavailable. Copy the selected {status.manual} manually.</div>}
      {status?.error && <p role="alert">{status.error}</p>}
      {status?.status && <p role="status">{status.status}</p>}
      <div className="row">
        <Button
          className="ui-control-sm"
          size="sm"
          focusableWhenDisabled={!!verify}
          disabled={busy}
          onClick={() => void run('Markdown')}
        >
          <Copy aria-hidden /> Copy Markdown
        </Button>
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
          focusableWhenDisabled={!!verify}
          disabled={busy}
          onClick={() => void run('download')}
        >
          <Download aria-hidden /> Save .md
        </Button>
        {single && (
          <Button
            className="ui-control-sm"
            variant="outline"
            size="sm"
            focusableWhenDisabled={!!verify}
            disabled={busy}
            onClick={() => void run('citation')}
          >
            <Copy aria-hidden /> Copy citation
          </Button>
        )}
        {share && (
          <Button
            className="ui-control-sm"
            variant="outline"
            size="sm"
            focusableWhenDisabled={!!verify}
            disabled={busy}
            onClick={() => void run('share')}
          >
            <Share2 aria-hidden /> Share Markdown
          </Button>
        )}
      </div>
      <div className="clip-notes">
        {subjectId && (
          <p>
            <bdi>{first.subjectHint || 'Subject'}</bdi>{' '}
            {(!first.subjectHint || sources.some(({ clip }) => clip.subjectTie)) && (
              <Reference id={subjectId} label="Subject" />
            )}
          </p>
        )}
        <div className="row">
          <NewKnowledgeNote origin={webOrigin} id={subjectId} />
          <Open href={webOrigin + '/en/knowledge/new?destination=notebook'}>
            {subjectId ? 'Choose another Subject' : 'New notebook note'}
          </Open>
        </div>
        <small>
          Opening Notes sends no clip. Copy Markdown and sign in if needed. For a notebook, choose Paste from Connect in
          a blank note.
        </small>
      </div>
    </div>
  );
}

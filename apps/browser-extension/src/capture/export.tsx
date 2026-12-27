import { useLayoutEffect, useRef, useState } from 'react';
import { citation, markdown } from '@rezics/web-clipper';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Copy, Download, Share2 } from 'lucide-react';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { useCapture } from './services';
import type { SavedClip } from './saved';
import { Reference, NewKnowledgeNote } from './choice';

export type Inclusion = { url: boolean; body: boolean; note: boolean };
export type Source = { clip: SavedClip; include: Inclusion };

export function defaults(clip: SavedClip): Inclusion {
  return { url: !/[?#]/.test(clip.url), body: !!clip.quote, note: false };
}

export function ClipOptions({ clip, include, change }: Source & { change: (value: Inclusion) => void }) {
  return (
    <div className="clip-options">
      {!!clip.highlights?.length && (
        <small>Highlight notes stay here. Use Copy highlights in the reader to include them.</small>
      )}
      {clip.markdown && (
        <Check checked={include.body} set={(body) => change({ ...include, body })}>
          {clip.quote ? 'Include passage' : 'Include full text and embedded links'}
        </Check>
      )}
      <Check checked={include.url} set={(url) => change({ ...include, url })}>
        Include the source URL in the citation
      </Check>
      {/[?#]/.test(clip.url) && <small>This address contains a query or fragment. Check it before including it.</small>}
      {clip.note.trim() && (
        <Check checked={include.note} set={(note) => change({ ...include, note })}>
          Include my annotation in Markdown
        </Check>
      )}
    </div>
  );
}

// A query may identify another page. Omit the entire address when it is withheld.
function projection({ clip, include }: Source) {
  return { ...clip, url: include.url ? clip.url : '', markdown: include.body ? clip.markdown : '' };
}

type CopyKind = 'Markdown' | 'citation';
type Result = { output: string; status?: string; error?: string; manual?: CopyKind };

export function ExportPreview({ sources, webOrigin }: { sources: Source[]; webOrigin: string }) {
  const { copy, download } = useConversations();
  const { share } = useCapture();
  const [result, report] = useState<Result>();
  const [busy, wait] = useState(false);
  const preview = useRef<HTMLTextAreaElement>(null);
  const first = sources[0]!.clip;
  const single = sources.length === 1;
  const subjectId = sources.every(({ clip }) => clip.subjectId === first.subjectId) ? first.subjectId : '';
  const output = sources
    .map((source) => markdown(projection(source), source.include.note ? source.clip.note : ''))
    .join('\n---\n\n');
  const status = result?.output === output ? result : undefined;

  function select(field: HTMLTextAreaElement) {
    if (status?.manual !== 'citation') return field.select();
    const text = citation(projection(sources[0]!));
    const start = field.value.indexOf(text);
    field.setSelectionRange(start, start + text.length);
  }

  useLayoutEffect(() => {
    if (result && !status) report(undefined);
    if (!busy && status?.manual) {
      preview.current?.focus();
      if (preview.current) select(preview.current);
    }
  }, [busy, result, status]);

  async function run(action: 'share' | 'download' | CopyKind) {
    wait(true);
    report(undefined);
    try {
      if (action === 'download') {
        download(
          single ? 'clip-' + first.captured.slice(0, 10) + '.md' : 'clips.md',
          new Blob([output], { type: 'text/markdown;charset=utf-8' }),
        );
      } else if (action === 'share') {
        await share!({ title: single ? first.title : 'Research clips', text: output });
        report({ output, status: 'Sent to the selected app.' });
      } else {
        await copy(action === 'Markdown' ? output : citation(projection(sources[0]!)));
        report({ output, status: action === 'Markdown' ? 'Markdown copied.' : 'Citation copied.' });
      }
    } catch (error) {
      if (action === 'citation' || action === 'Markdown') report({ output, manual: action });
      else if (error instanceof DOMException && error.name === 'AbortError') report({ output, status: 'Cancelled.' });
      else report({ output, error: 'Could not ' + action + '. Copy Markdown instead.' });
    } finally {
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
        <Button className="ui-control-sm" size="sm" disabled={busy} onClick={() => void run('Markdown')}>
          <Copy aria-hidden /> Copy Markdown
        </Button>
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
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
        <NewKnowledgeNote origin={webOrigin} id={subjectId} />
        <small>Opening Notes sends no clip. Sign in if needed, then paste and save.</small>
      </div>
    </div>
  );
}

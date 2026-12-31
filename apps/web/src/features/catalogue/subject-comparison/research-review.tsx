import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Download } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { browserPublicOrigin } from '../../../shell/origin';
import type { Presentation } from './reading';
import { approvedIssues, issueText, type Context, type Reading, type Selection } from './research';
import { Sources } from './research-evidence';

export function issueLabels() {
  return {
    difference: m.ai_handoff_comparison_difference(),
    relationship: m.ai_handoff_comparison_relationship(),
    unresolved: m.ai_handoff_comparison_unresolved(),
    fact: m.knowledge_reference_fact(),
    revision: (revision: number) => m.changes_revision({ revision }),
  };
}

type Props = {
  reading: Reading;
  context: Context;
  selected: number[];
  peers: Presentation['peers'];
  edits: Selection[];
  update: (edits: Selection[]) => void;
  preview: boolean;
  next: () => void;
  back: () => void;
  begin: (() => void) | undefined;
};

export function Findings({ reading, context, selected, peers, edits, update, preview, next, back, begin }: Props) {
  const labels = issueLabels();
  const approved = approvedIssues(context, edits);
  const count = edits.filter((item) => item.include).length;
  const change = (index: number, patch: Partial<Pick<Selection, 'include' | 'text'>>) =>
    update(edits.map((issue, i) => (i === index ? { ...issue, ...patch } : issue)));
  return (
    <>
      {!edits.length ? (
        <p role="status">{m.ai_handoff_comparison_empty()}</p>
      ) : (
        !preview && <p className="text-sm text-muted-foreground">{m.ai_handoff_comparison_review()}</p>
      )}
      <ol className="divide-y">
        {edits.map(({ include, text, category, sources }, i) => {
          if (preview && !include) return null;
          const number = i + 1;
          return (
            <li key={i} className="grid min-w-0 gap-1 pb-3 not-first:pt-3">
              {preview ? (
                <>
                  <h2 className="font-semibold">{labels[category]}</h2>
                  <p dir="auto">{text.trim()}</p>
                </>
              ) : (
                <>
                  <label className="ui-touch-target flex w-fit cursor-pointer items-center gap-2 text-sm font-semibold">
                    <Checkbox checked={include} onCheckedChange={(on) => change(i, { include: on })} />
                    {m.ai_handoff_comparison_include({ number })} · {labels[category]}
                  </label>
                  <Textarea
                    aria-label={m.ai_handoff_comparison_wording({ number })}
                    value={text}
                    dir="auto"
                    maxLength={640}
                    autoComplete="off"
                    className="min-h-16"
                    onChange={(event) => change(i, { text: event.currentTarget.value })}
                  />
                </>
              )}
              <Sources rows={sources.map((n) => reading.rows[selected[n - 1]!]!)} peers={peers} />
            </li>
          );
        })}
      </ol>
      {!!count && !approved && <p role="alert">{m.ai_handoff_comparison_invalid()}</p>}
      {preview && begin && <p className="text-sm">{m.ai_handoff_comparison_note()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {preview
          ? begin && (
              <Button type="button" className="ui-control" onClick={begin}>
                {m.research_continue()}
              </Button>
            )
          : !!edits.length && (
              <Button type="button" className="ui-control" disabled={!approved} onClick={next}>
                {m.ai_handoff_comparison_result({ count })}
              </Button>
            )}
        <Button type="button" variant="outline" className="ui-control" onClick={back}>
          {preview ? m.ai_handoff_comparison_back() : m.ai_handoff_again()}
        </Button>
      </div>
      {preview && approved && (
        <Report prepare={() => issueText(reading, selected, approved, labels, browserPublicOrigin())} />
      )}
    </>
  );
}

function Report({ prepare }: { prepare: () => string | undefined }) {
  const [text] = useState(() => {
    try {
      return prepare();
    } catch {
      return;
    }
  });
  const [notice, notify] = useState('');
  const preview = useRef<HTMLDetailsElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  if (!text) return <p role="alert">{m.subject_compare_export_unavailable()}</p>;
  function download() {
    try {
      downloadLocalBlob(new Blob([text!], { type: 'text/plain;charset=utf-8' }), 'rezics-findings.txt');
      notify(m.subject_compare_export_requested());
    } catch {
      notify(m.conversation_import_download_failed());
      if (preview.current) preview.current.open = true;
      field.current?.focus();
      field.current?.select();
    }
  }
  return (
    <div className="space-y-2 border-t pt-3 text-sm">
      <p className="text-muted-foreground">{m.ai_handoff_comparison_download()}</p>
      <details ref={preview}>
        <NativeDisclosureSummary>{m.research_preview()}</NativeDisclosureSummary>
        <Textarea
          ref={field}
          readOnly
          aria-label={m.research_preview()}
          spellCheck={false}
          value={text}
          className="mt-2 max-h-64"
        />
      </details>
      <Button type="button" variant="outline" className="ui-control" onClick={download}>
        <Download aria-hidden />
        {m.cite_text()}
      </Button>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

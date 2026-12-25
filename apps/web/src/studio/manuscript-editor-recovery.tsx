import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { manuscriptCopy } from './manuscript-editor-copy';
import { documentText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import {
  exportRawWriting,
  exportWriting,
  PortableWritingError,
  type WritingRepairs,
} from '../threads/portable-writing';
import { portableErrorText } from '../threads/portable-writing-controls';
import { WritingRepairNotice, writingActionClass } from '../threads/portable-writing-preview';
import { currentClipboard, writeCodeToClipboard } from '../threads/wide-document-copy';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';

type Result =
  | { kind: 'pending' }
  | { kind: 'error'; message: string }
  | { kind: 'copied'; repairs: WritingRepairs | null }
  | { kind: 'manual'; repairs: WritingRepairs | null; content: string };

/** Only an explicit copy can move this working snapshot out of the editor. No import or save runs here. */
export function ManuscriptRecovery({
  visit,
  state,
  locale,
}: {
  visit: ManuscriptEditorVisit;
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  locale: Locale;
}) {
  const options = { locale };
  const [result, setResult] = useState<Result>();
  const field = useRef<HTMLTextAreaElement>(null);
  const { working, snapshot, recovery } = state;
  const current = () => visit.isCurrent() && visit.snapshot() === state;

  useLayoutEffect(
    () =>
      visit.subscribe(() => {
        if (field.current) field.current.value = '';
        setResult(undefined);
      }),
    [visit],
  );
  useLayoutEffect(() => {
    if (result?.kind === 'manual') {
      field.current?.focus();
      field.current?.select();
    }
  }, [result]);

  async function copy(format: 'text' | 'json') {
    if (!current() || snapshot === 'pending' || result?.kind === 'pending') return;
    setResult({ kind: 'pending' });
    try {
      // A failed snapshot leaves the last valid body behind. Only the editor's actual failed nodes are current.
      let content: string;
      let repairs: WritingRepairs | null = null;
      if (snapshot === 'invalid') {
        if (!recovery || format !== 'json') throw new PortableWritingError('recovery');
        content = exportRawWriting(recovery).content;
      } else if (format === 'text') {
        content = [working.title, documentText(working.body)].filter(Boolean).join('\n\n');
      } else {
        const file = exportWriting(working.body, 'json');
        content = file.content;
        repairs = file.repairs;
      }
      const outcome = await writeCodeToClipboard(content, currentClipboard());
      if (!current()) return;
      setResult(outcome === 'copied' ? { kind: 'copied', repairs } : { kind: 'manual', repairs, content });
    } catch (error) {
      if (!current()) return;
      const code = error instanceof PortableWritingError ? error.code : 'recovery';
      setResult({ kind: 'error', message: portableErrorText(code) });
    }
  }

  const disabled = result?.kind === 'pending' || snapshot === 'pending';
  return (
    <div className="studio-stack" aria-busy={result?.kind === 'pending'}>
      <p role="alert">{manuscriptCopy[locale].conflict}</p>
      {snapshot === 'invalid' ? (
        <>
          <p className="studio-help">{m.thread_portable_raw_warning({}, options)}</p>
          <Button type="button" className={writingActionClass} disabled={disabled} onClick={() => void copy('json')}>
            {m.arc_author_recover_json({}, options)}
          </Button>
        </>
      ) : (
        <div className="studio-action-row">
          <Button type="button" className={writingActionClass} disabled={disabled} onClick={() => void copy('text')}>
            {m.arc_author_recover_text({}, options)}
          </Button>
          <NativeDisclosure label={m.arc_author_recover_json({}, options)} className="open:w-full">
            <div className="studio-stack">
              <p className="studio-help">{m.arc_author_recover_help({}, options)}</p>
              <p className="studio-help">
                {m.arc_author_paste_hint({ action: m.arc_author_paste_open({}, options) }, options)}
              </p>
              <Button
                type="button"
                variant="outline"
                className={writingActionClass}
                disabled={disabled}
                onClick={() => void copy('json')}
              >
                {m.thread_portable_copy({}, options)}
              </Button>
            </div>
          </NativeDisclosure>
        </div>
      )}
      {result?.kind === 'error' ? <p role="alert">{result.message}</p> : null}
      {result?.kind === 'copied' ? <p role="status">{m.thread_portable_copied({}, options)}</p> : null}
      {result?.kind === 'manual' ? (
        <>
          <p role="alert">{m.thread_portable_error_copy({}, options)}</p>
          <Textarea
            readOnly
            ref={field}
            value={result.content}
            aria-label={m.thread_portable_copy_hint({}, options)}
            className="min-h-32 max-h-72"
          />
        </>
      ) : null}
      {result && 'repairs' in result && result.repairs ? <WritingRepairNotice repairs={result.repairs} /> : null}
    </div>
  );
}

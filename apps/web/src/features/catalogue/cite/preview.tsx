import { useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { NoteParts } from './chicago';
import { inputLimit, locationLimit, validLocation } from './format';

export function LocationField({
  location,
  locale,
  onChange,
  onEnter,
}: {
  location: string;
  locale: Locale;
  onChange: (value: string) => void;
  onEnter?: () => void;
}) {
  const id = useId();
  const invalid = !validLocation(location);
  return (
    <>
      <label className="grid min-w-0 gap-1 text-sm font-medium">
        {m.subject_citation_location({}, { locale })}
        <Input
          dir="auto"
          autoComplete="off"
          placeholder={m.subject_citation_example({}, { locale })}
          value={location}
          maxLength={inputLimit}
          aria-invalid={invalid}
          aria-describedby={invalid ? id : undefined}
          onKeyDown={(event) => {
            if (onEnter && !event.nativeEvent.isComposing && event.key === 'Enter') {
              event.preventDefault();
              onEnter();
            }
          }}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </label>
      {invalid && (
        <p role="alert" id={id}>
          {m.subject_citation_limit({ limit: String(locationLimit) }, { locale })}
        </p>
      )}
    </>
  );
}

export function CitationPreview({
  text,
  locale,
  shortened,
  group,
  note,
  entries,
  actions,
}: {
  text: string;
  locale: Locale;
  shortened: boolean;
  group?: 'text' | 'inline' | 'csl' | 'bib';
  note?: NoteParts;
  entries?: NoteParts[];
  actions?: ReactNode;
}) {
  const o = { locale };
  const structured = group === 'csl' || group === 'bib';
  const list = group === 'text';
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle');
  const pending = useRef(false);
  const rich = useRef<HTMLDivElement>(null);
  function selectNote() {
    if (rich.current) window.getSelection()?.selectAllChildren(rich.current);
  }
  // Editing away and back must not make an older clipboard completion current.
  const [draft, setDraft] = useState({ text, version: 0 });
  if (draft.text !== text) {
    setDraft({ text, version: draft.version + 1 });
    if (status !== 'pending') setStatus('idle');
  }
  const [completed, setCompleted] = useState(0);
  async function copy() {
    if (pending.current) return;
    pending.current = true;
    setStatus('pending');
    try {
      if ((note || entries) && rich.current) {
        // Only React text nodes, title italics and our fixed paragraph formatting go into the paste.
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([rich.current.innerHTML], { type: 'text/html' }),
          }),
        ]);
      } else await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('manual');
    } finally {
      pending.current = false;
      setCompleted(draft.version);
    }
  }
  return (
    <>
      {shortened && (
        <p role="status" className="text-sm">
          {m.subject_citation_short({}, o)}
        </p>
      )}
      {note || entries ? (
        <div
          ref={rich}
          lang="en"
          dir="ltr"
          tabIndex={0}
          aria-label={entries ? m.cite_bibliography({}, o) : m.subject_citation_preview({}, o)}
          role="group"
          onFocus={selectNote}
          onClick={selectNote}
          className={`${entries ? 'max-h-[48dvh]' : 'max-h-[30dvh]'} overflow-auto rounded-xl border bg-muted/40 p-3 text-base leading-relaxed wrap-anywhere select-text`}
        >
          {entries
            ? entries.map((entry, index) => (
                <p key={index} style={{ marginLeft: '0.5in', textIndent: '-0.5in', marginBottom: '0.5em' }}>
                  {entry.before}
                  <i>{entry.title}</i>
                  {entry.after}
                </p>
              ))
            : note && (
                <>
                  {note.before}
                  <i>{note.title}</i>
                  {note.after}
                </>
              )}
        </div>
      ) : (
        <Textarea
          readOnly
          dir={structured || group === 'inline' ? 'ltr' : 'auto'}
          spellCheck={false}
          aria-label={
            group === 'bib'
              ? 'BibLaTeX'
              : structured
                ? 'CSL-JSON'
                : list
                  ? m.cite_bibliography({}, o)
                  : m.subject_citation_preview({}, o)
          }
          className={
            structured
              ? 'max-h-[32dvh] font-mono text-xs wrap-anywhere'
              : list
                ? 'max-h-[48dvh] wrap-anywhere'
                : group === 'inline'
                  ? 'min-h-11 max-h-[20dvh] wrap-anywhere'
                  : 'max-h-[16lh] wrap-anywhere'
          }
          value={text}
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
        />
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        {!group && actions}
        <Button
          type="button"
          className="ui-control"
          variant={actions && !group ? 'outline' : 'default'}
          aria-disabled={status === 'pending'}
          onClick={copy}
        >
          {group === 'bib'
            ? m.cite_bib_copy({}, o)
            : structured
              ? m.cite_csl_copy({}, o)
              : list
                ? m.cite_copy_list({}, o)
                : m.subject_citation_copy({}, o)}
        </Button>
        {group && actions}
        <span role="status" className="text-sm text-muted-foreground">
          {completed === draft.version &&
            status === 'copied' &&
            (structured
              ? m.following_reading_copied({}, o)
              : list
                ? m.cite_copied({}, o)
                : m.subject_citation_copied({}, o))}
          {completed === draft.version && status === 'manual' && m.following_reading_copy_failed({}, o)}
        </span>
      </div>
    </>
  );
}

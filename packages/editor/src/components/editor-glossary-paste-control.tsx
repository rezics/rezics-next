import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { Editor } from '@tiptap/core';
import { useId, useLayoutEffect, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { BookA } from 'lucide-react';
import { EditorExtensionAction } from './editor-extension-action.tsx';
import {
  applyGlossaryPaste,
  glossaryPasteFits,
  maxGlossaryLocaleLength,
  previewGlossaryPaste,
  type GlossaryPasteFormat,
  type GlossaryTerm,
} from './editor-glossary-paste.ts';

type PreviewResult = ReturnType<typeof previewGlossaryPaste>;
type Addition = { editor: Editor; document: Editor['state']['doc'] };

export interface GlossaryPasteLabels {
  title: string;
  sourceLocale: string;
  translationLocale: string;
  paste: string;
  columnOrder: string;
  terms: string;
  identified: string;
  termsInstructions: string;
  instructions: string;
  preview: string;
  selectAll: string;
  add: string;
  cancel: string;
  same: string;
  different: string;
  draft: string;
  pasted: string;
  inspect: string;
  added: string;
  stale: string;
  invalid: string;
  plainTextRequired: string;
  tooLarge: string;
  tooManyRows: string;
  empty: string;
  invalidLocales: string;
  invalidTermsRow: (line: number) => string;
  invalidRow: (line: number) => string;
  duplicateId: (line: number) => string;
}

const buttonClass = 'h-auto min-h-11 max-w-full whitespace-normal text-start';

function Term({ term, compare }: { term: GlossaryTerm; compare?: GlossaryTerm }) {
  const { source, reading, translation, sourceLocale, translationLocale } = term;
  const changed = (field: keyof GlossaryTerm) => compare && term[field] !== compare[field];
  return (
    <>
      {changed('sourceLocale') && (
        <bdi dir="ltr" className="font-semibold">
          [{sourceLocale}]{' '}
        </bdi>
      )}
      <bdi lang={sourceLocale} className={changed('source') ? 'font-semibold' : undefined}>
        {!compare && reading ? (
          <ruby>
            {source}
            <rt>{reading}</rt>
          </ruby>
        ) : (
          source
        )}
      </bdi>
      {compare && reading && (
        <bdi lang={sourceLocale} className={changed('reading') ? 'font-semibold' : undefined}>
          {' '}
          ({reading})
        </bdi>
      )}
      {' → '}
      {changed('translationLocale') && (
        <bdi dir="ltr" className="font-semibold">
          [{translationLocale}]{' '}
        </bdi>
      )}
      <bdi lang={translationLocale} className={changed('translation') ? 'font-semibold' : undefined}>
        {translation}
      </bdi>
    </>
  );
}

export function EditorGlossaryPasteControl({
  editor,
  labels,
  disabled,
  isCurrent,
}: {
  editor: Editor;
  labels: GlossaryPasteLabels;
  disabled?: boolean;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<GlossaryPasteFormat>('terms');
  const [input, setInput] = useState('');
  const [rejectedPaste, setRejectedPaste] = useState<'plainTextRequired' | 'tooLarge' | null>(null);
  const [sourceLocale, setSourceLocale] = useState('');
  const [translationLocale, setTranslationLocale] = useState('');
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [message, setMessage] = useState<string | Addition>('');
  const preview = result && 'preview' in result ? result.preview : null;
  const identifiers = preview?.entries.flatMap((entry) => (entry.id ? [entry.id] : []));
  const error = rejectedPaste ? { error: rejectedPaste } : result && 'error' in result ? result : null;

  useLayoutEffect(() => {
    if (typeof message === 'string') return;
    // The add has already dispatched. Moving the caret keeps the same document, undo does not.
    const retireIfStale = () => {
      if (editor !== message.editor || !isCurrent() || editor.state.doc !== message.document) setMessage('');
    };
    retireIfStale();
    editor.on('transaction', retireIfStale);
    return () => {
      editor.off('transaction', retireIfStale);
    };
  }, [editor, isCurrent, message]);

  function close(status: Addition | '' = '') {
    setOpen(false);
    setInput('');
    setRejectedPaste(null);
    setSourceLocale('');
    setTranslationLocale('');
    setResult(null);
    setSelected(new Set());
    setMessage(status);
  }

  function review() {
    if (disabled || rejectedPaste || !isCurrent()) return;
    const next = previewGlossaryPaste(editor.state.doc, input, format, sourceLocale.trim(), translationLocale.trim());
    setResult(next);
    setSelected(new Set());
    setMessage('');
  }

  function add() {
    if (disabled || !preview || !selected.size) return;
    const outcome = applyGlossaryPaste(editor, preview, selected, isCurrent);
    if (outcome === 'applied') close({ editor, document: editor.state.doc });
    else {
      if (outcome === 'stale') {
        setResult(null);
        setSelected(new Set());
      }
      setMessage(labels[outcome]);
    }
  }

  function toggle(line: number, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(line);
      else next.delete(line);
      return next;
    });
  }

  return (
    <>
      <EditorExtensionAction
        id="glossary"
        icon={BookA}
        label={labels.title}
        disabled={!!disabled}
        onSelect={() => {
          if (!isCurrent() || editor.view.composing) return;
          setMessage('');
          setOpen(true);
        }}
      />
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={labels.title}
        description={null}
        closeLabel={labels.cancel}
        finalFocus={() => (isCurrent() ? editor.view.dom : false)}
        className="sm:max-w-2xl"
      >
        <div className="min-w-0 space-y-3">
          <div
            className="grid min-w-0 gap-3 sm:grid-cols-2"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-source`}>{labels.sourceLocale}</Label>
              <Input
                id={`${id}-source`}
                value={sourceLocale}
                maxLength={maxGlossaryLocaleLength}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setSourceLocale(event.currentTarget.value);
                  setResult(null);
                  setMessage('');
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-translation`}>{labels.translationLocale}</Label>
              <Input
                id={`${id}-translation`}
                value={translationLocale}
                maxLength={maxGlossaryLocaleLength}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setTranslationLocale(event.currentTarget.value);
                  setResult(null);
                  setMessage('');
                }}
              />
            </div>
          </div>
          <ChoiceField<GlossaryPasteFormat>
            label={labels.columnOrder}
            className="min-h-11"
            value={format}
            items={[
              { value: 'terms', label: labels.terms },
              { value: 'identified', label: labels.identified },
            ]}
            onValueChange={(next) => {
              setFormat(next);
              setResult(null);
              setSelected(new Set());
              setMessage('');
            }}
          />
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-paste`}>{labels.paste}</Label>
            <p id={`${id}-instructions`} className="text-sm text-muted-foreground">
              {format === 'terms' ? labels.termsInstructions : labels.instructions}
            </p>
            <Textarea
              id={`${id}-paste`}
              aria-describedby={`${id}-instructions`}
              value={input}
              rows={4}
              spellCheck={false}
              onPaste={(event) => {
                // The textarea's native paste retains the plain text and its undo history.
                const text = event.clipboardData.getData('text/plain');
                const { value, selectionStart, selectionEnd } = event.currentTarget;
                if (
                  text &&
                  glossaryPasteFits(text) &&
                  glossaryPasteFits(value.slice(0, selectionStart) + text + value.slice(selectionEnd))
                ) {
                  return;
                }
                event.preventDefault();
                setRejectedPaste(text ? 'tooLarge' : 'plainTextRequired');
                setResult(null);
                setMessage('');
              }}
              onChange={(event) => {
                const text = event.currentTarget.value;
                const fits = glossaryPasteFits(text);
                if (fits) setInput(text);
                setRejectedPaste(fits ? null : 'tooLarge');
                setResult(null);
                setMessage('');
              }}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error.error === 'invalidRow'
                ? (format === 'terms' ? labels.invalidTermsRow : labels.invalidRow)(error.line)
                : error.error === 'duplicateId'
                  ? labels.duplicateId(error.line)
                  : labels[error.error]}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={disabled || rejectedPaste !== null || !input}
              onClick={review}
            >
              {labels.preview}
            </Button>
            <Button type="button" variant="ghost" className={buttonClass} onClick={() => close()}>
              {labels.cancel}
            </Button>
          </div>
          {preview ? (
            <div className="min-w-0 space-y-2">
              <Button
                type="button"
                variant="outline"
                className={buttonClass}
                disabled={!preview.entries.some((entry) => entry.match === null)}
                onClick={() =>
                  setSelected(
                    new Set(preview.entries.filter((entry) => entry.match === null).map((entry) => entry.line)),
                  )
                }
              >
                {labels.selectAll}
              </Button>
              <ul aria-label={labels.preview} tabIndex={0} className="max-h-80 divide-y divide-border overflow-auto">
                {preview.entries.map((entry) => (
                  <li key={entry.line}>
                    <label className="flex min-h-11 min-w-0 items-start gap-2 p-1 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        disabled={entry.match !== null}
                        checked={selected.has(entry.line)}
                        onChange={(event) => toggle(entry.line, event.currentTarget.checked)}
                      />
                      <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {entry.id !== null && (
                          <>
                            <bdi dir="ltr" title={entry.id} className="font-mono text-xs text-muted-foreground">
                              {shortenIdentifier(entry.id, identifiers)}
                            </bdi>
                            {' · '}
                          </>
                        )}
                        {entry.match && typeof entry.match === 'object' ? (
                          <>
                            <strong>{labels.different}</strong>
                            <span className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                              <span className="text-muted-foreground">{labels.draft}</span>
                              <span>
                                <Term term={entry.match} compare={entry} />
                              </span>
                              <span className="text-muted-foreground">{labels.pasted}</span>
                              <span>
                                <Term term={entry} compare={entry.match} />
                              </span>
                            </span>
                          </>
                        ) : (
                          <>
                            {entry.match === 'same' && <>{labels.same} · </>}
                            {entry.match === 'inspect' && (
                              <>
                                <strong>{labels.inspect}</strong> ·{' '}
                              </>
                            )}
                            <Term term={entry} />
                          </>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <Button type="button" className={buttonClass} disabled={disabled || !selected.size} onClick={add}>
                {labels.add}
              </Button>
            </div>
          ) : null}
          {typeof message === 'string' && message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
        </div>
      </ResponsiveDialog>
      {typeof message !== 'string' && (
        <p role="status" className="text-sm">
          {labels.added}
        </p>
      )}
    </>
  );
}

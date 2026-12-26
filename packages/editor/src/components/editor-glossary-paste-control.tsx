import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { Editor } from '@tiptap/core';
import { useId, useRef, useState } from 'react';
import {
  applyGlossaryPaste,
  glossaryPasteFits,
  maxGlossaryLocaleLength,
  previewGlossaryPaste,
  type GlossaryPasteFormat,
} from './editor-glossary-paste.ts';

type PreviewResult = ReturnType<typeof previewGlossaryPaste>;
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
  exists: string;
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
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<GlossaryPasteFormat>('terms');
  const [input, setInput] = useState('');
  const [rejectedPaste, setRejectedPaste] = useState<'plainTextRequired' | 'tooLarge' | null>(null);
  const [sourceLocale, setSourceLocale] = useState('');
  const [translationLocale, setTranslationLocale] = useState('');
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [message, setMessage] = useState('');
  const preview = result && 'preview' in result ? result.preview : null;
  const identifiers = preview?.entries.flatMap((entry) => (entry.id ? [entry.id] : []));
  const error = rejectedPaste ? { error: rejectedPaste } : result && 'error' in result ? result : null;

  function close(status = '') {
    setOpen(false);
    setInput('');
    setRejectedPaste(null);
    setSourceLocale('');
    setTranslationLocale('');
    setResult(null);
    setSelected(new Set());
    setMessage(status);
    trigger.current?.focus();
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
    if (outcome === 'applied') close(labels.added);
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
    <div className="mt-3 min-w-0 space-y-3 border-t border-border pt-3">
      <Button
        ref={trigger}
        id={`${id}-trigger`}
        type="button"
        variant="outline"
        className={buttonClass}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled && !open}
        onClick={() => {
          if (open) close();
          else {
            setMessage('');
            setOpen(true);
          }
        }}
      >
        {labels.title}
      </Button>
      {open ? (
        <section id={id} aria-labelledby={`${id}-trigger`} className="min-w-0 space-y-3">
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
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-format`}>{labels.columnOrder}</Label>
            <NativeSelect
              id={`${id}-format`}
              className="max-w-full [&>select]:h-11"
              value={format}
              onChange={(event) => {
                setFormat(event.currentTarget.value === 'identified' ? 'identified' : 'terms');
                setResult(null);
                setSelected(new Set());
                setMessage('');
              }}
            >
              <NativeSelectOption value="terms">{labels.terms}</NativeSelectOption>
              <NativeSelectOption value="identified">{labels.identified}</NativeSelectOption>
            </NativeSelect>
          </div>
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
                disabled={!preview.entries.some((entry) => !entry.exists)}
                onClick={() =>
                  setSelected(new Set(preview.entries.filter((entry) => !entry.exists).map((entry) => entry.line)))
                }
              >
                {labels.selectAll}
              </Button>
              <ul className="max-h-80 divide-y divide-border overflow-auto">
                {preview.entries.map((entry) => (
                  <li key={entry.line}>
                    <label className="flex min-h-11 min-w-0 items-start gap-2 p-1 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        disabled={entry.exists}
                        checked={selected.has(entry.line)}
                        onChange={(event) => toggle(entry.line, event.currentTarget.checked)}
                      />
                      <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
                        <bdi lang={preview.sourceLocale}>
                          {entry.reading ? (
                            <ruby>
                              {entry.source}
                              <rt>{entry.reading}</rt>
                            </ruby>
                          ) : (
                            entry.source
                          )}
                        </bdi>
                        {' → '}
                        <bdi lang={preview.translationLocale}>{entry.translation}</bdi>
                        {entry.exists ? <> · {labels.exists}</> : null}
                        {entry.id !== null && (
                          <>
                            {' '}
                            <bdi dir="ltr" title={entry.id} className="font-mono text-xs text-muted-foreground">
                              {shortenIdentifier(entry.id, identifiers)}
                            </bdi>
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
        </section>
      ) : null}
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}

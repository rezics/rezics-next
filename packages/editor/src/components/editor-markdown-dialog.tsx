'use client';

import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { Editor } from '@tiptap/core';
import { useId, useRef, useState } from 'react';
import { DocumentBody } from './document-body.tsx';
import { reviewMarkdown, type prepareMarkdownInsertion } from './editor-markdown-insertion.ts';
import { editorLabel, type EditorSourceLabels } from './editor-workbench-labels.ts';
import type { RichTextEditorLabels } from './editor-labels.ts';

export function MarkdownDialog({
  editor,
  target,
  text,
  labels,
  onClose,
}: {
  editor: Editor;
  target: ReturnType<typeof prepareMarkdownInsertion>;
  text: EditorSourceLabels;
  labels: RichTextEditorLabels;
  onClose: (applied: boolean) => void;
}) {
  const field = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const [source, setSource] = useState('');
  const [preview, setPreview] = useState<DocumentSnapshot>();
  const [failure, setFailure] = useState<string>();

  function edit(error?: string) {
    setFailure(error);
    setPreview(undefined);
    requestAnimationFrame(() => input.current?.focus());
  }

  function review() {
    if (composing.current || editor.isDestroyed || editor.view.composing) return;
    if (!target?.current()) return edit(text.markdownStale);
    const result = reviewMarkdown(editor, source);
    if (typeof result === 'string') return edit(text[result]);
    setPreview(result);
  }

  function insert() {
    if (composing.current || editor.isDestroyed || editor.view.composing) return;
    if (!target?.current()) return edit(text.markdownStale);
    if (!preview || !target.apply(preview)) return edit(text.markdownDeclined);
    onClose(true);
  }

  return (
    <ResponsiveDialog
      open
      title={text.insertMarkdown}
      description={target ? editorLabel(text.markdownPlace, { number: target.number }) : text.markdownTarget}
      closeLabel={labels.cancel}
      finalFocus={() => false}
      onOpenChange={(open) => {
        if (!open && !composing.current) onClose(false);
      }}
      onOpenChangeComplete={(open) => {
        if (open) input.current?.focus();
      }}
    >
      {target ? (
        <div className="grid min-w-0 gap-3">
          {preview ? (
            <>
              <div
                role="region"
                aria-label={text.markdownReview}
                tabIndex={0}
                ref={(node) => {
                  node?.focus();
                }}
                className="max-h-[45dvh] min-w-0 overflow-auto overscroll-contain rounded-lg border p-3 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <DocumentBody document={preview} labels={{ taskStatus: labels.taskList }} />
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => edit()}>
                  {text.markdownBack}
                </Button>
                <Button type="button" onClick={insert}>
                  {text.insertMarkdown}
                </Button>
              </div>
            </>
          ) : (
            <>
              <Field data-invalid={!!failure || undefined}>
                <FieldLabel htmlFor={field}>{text.markdownHint}</FieldLabel>
                <Textarea
                  id={field}
                  ref={input}
                  rows={8}
                  className="max-h-[40dvh] min-h-32 min-w-0 font-mono text-foreground"
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="off"
                  aria-invalid={!!failure}
                  aria-describedby={failure ? field + '-error' : undefined}
                  value={source}
                  onCompositionStart={() => {
                    composing.current = true;
                  }}
                  onCompositionEnd={() => {
                    composing.current = false;
                  }}
                  onKeyDown={(event) => {
                    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)
                      event.stopPropagation();
                  }}
                  onChange={(event) => {
                    setSource(event.target.value);
                    setFailure(undefined);
                  }}
                />
              </Field>
              {failure ? (
                <p id={field + '-error'} role="alert" className="text-sm text-destructive">
                  {failure}
                </p>
              ) : null}
              <Button type="button" className="justify-self-end" disabled={!source.trim()} onClick={review}>
                {text.markdownReview}
              </Button>
            </>
          )}
        </div>
      ) : null}
    </ResponsiveDialog>
  );
}

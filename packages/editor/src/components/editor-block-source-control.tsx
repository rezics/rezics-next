'use client';

import type { DocumentProfile } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { Editor } from '@tiptap/core';
import { Code } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { applyBlockMarkdown, captureBlockMarkdown, type BlockMarkdownTarget } from './editor-block-source.ts';
import { editorSourceLabels, type EditorSourceLabels } from './editor-workbench-labels.ts';

type Props = {
  editor: Editor;
  profile: DocumentProfile;
  isCurrent: () => boolean;
  labels: Partial<EditorSourceLabels>;
  apply: string;
  cancel: string;
  showTrigger: boolean;
};

function SourceForm({
  editor,
  target,
  isCurrent,
  onClose,
  labels,
  apply,
  cancel,
}: Omit<Props, 'labels' | 'profile' | 'showTrigger'> & {
  target: BlockMarkdownTarget;
  onClose: () => void;
  labels: EditorSourceLabels;
}) {
  const field = useId();
  const composing = useRef(false);
  const [draft, setDraft] = useState(target.source);
  const [failure, setFailure] = useState<'stale' | 'invalid' | null>(null);
  return (
    <form
      className="grid min-w-0 gap-3"
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
      }}
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (composing.current || editor.isDestroyed || editor.view.composing) return;
        const result = applyBlockMarkdown(editor, target, draft, isCurrent);
        if (result === 'applied' || result === 'unchanged') onClose();
        else setFailure(result);
      }}
    >
      <label htmlFor={field}>{labels.sourceInput}</label>
      <Textarea
        id={field}
        dir="ltr"
        className="min-w-0 font-mono"
        rows={9}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-invalid={failure !== null}
        {...(failure !== null ? { 'aria-describedby': `${field}-failure` } : {})}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setFailure(null);
        }}
      />
      {failure ? (
        <p id={`${field}-failure`} role="alert" className="text-sm text-destructive">
          {failure === 'stale' ? labels.sourceStale : labels.sourceInvalid}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {cancel}
        </Button>
        <Button type="submit">{apply}</Button>
      </div>
    </form>
  );
}

export function EditorBlockSourceControl({
  editor,
  profile,
  isCurrent,
  labels: overrides,
  apply,
  cancel,
  showTrigger,
}: Props) {
  const [panel, setPanel] = useState<{ target: BlockMarkdownTarget | null } | null>(null);
  const labels = { ...editorSourceLabels, ...overrides };
  const current = () => isCurrent() && !editor.isDestroyed && editor.isEditable;
  const close = () => setPanel(null);
  return (
    <>
      {showTrigger ? (
        <Button
          type="button"
          variant="ghost"
          aria-label={labels.editBlockSource}
          title={labels.editBlockSource}
          aria-haspopup="dialog"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!current() || editor.view.composing) return;
            setPanel({ target: captureBlockMarkdown(editor, profile) });
          }}
        >
          <Code aria-hidden="true" data-icon="inline-start" />
          <span className="hidden md:inline">{labels.editBlockSource}</span>
        </Button>
      ) : null}
      <ResponsiveDialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={labels.editBlockSource}
        description={labels.sourceDescription}
        closeLabel={cancel}
        finalFocus={() => (current() ? editor.view.dom : false)}
      >
        {panel?.target ? (
          <SourceForm
            editor={editor}
            target={panel.target}
            isCurrent={isCurrent}
            onClose={close}
            labels={labels}
            apply={apply}
            cancel={cancel}
          />
        ) : (
          <p>{labels.sourceUnavailable}</p>
        )}
      </ResponsiveDialog>
    </>
  );
}

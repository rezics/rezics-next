'use client';

import type { DocumentProfile } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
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

type SourceTargets = {
  commonmark: BlockMarkdownTarget | null;
  scripts: BlockMarkdownTarget | null;
};

function requiresScripts(targets: SourceTargets | null) {
  return targets?.commonmark === null && targets.scripts !== null;
}

function SourceForm({
  editor,
  targets,
  isCurrent,
  onClose,
  labels,
  apply,
}: Omit<Props, 'cancel' | 'labels' | 'profile' | 'showTrigger'> & {
  targets: SourceTargets;
  onClose: () => void;
  labels: EditorSourceLabels;
}) {
  const field = useId();
  const source = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const [scriptsEnabled, setScriptsEnabled] = useState(requiresScripts(targets));
  const [editedSource, setEditedSource] = useState<string>();
  const [failure, setFailure] = useState<'stale' | 'invalid' | null>(null);
  const target = scriptsEnabled ? targets.scripts : targets.commonmark;
  const draft = editedSource ?? target?.source ?? '';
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
        if (!target || composing.current || editor.isDestroyed || editor.view.composing) return;
        const result = applyBlockMarkdown(editor, target, draft, isCurrent);
        if (result === 'applied' || result === 'unchanged') onClose();
        else {
          setFailure(result);
          source.current?.focus();
        }
      }}
    >
      {targets.scripts ? (
        <Field orientation="horizontal" data-disabled={editedSource !== undefined || undefined}>
          <Checkbox
            id={`${field}-scripts`}
            checked={scriptsEnabled}
            disabled={editedSource !== undefined}
            onCheckedChange={(checked) => {
              setScriptsEnabled(checked === true);
              setFailure(null);
            }}
          />
          <FieldLabel htmlFor={`${field}-scripts`}>{labels.sourceScripts}</FieldLabel>
        </Field>
      ) : null}
      {target ? (
        <Field data-invalid={failure !== null || undefined}>
          <FieldLabel htmlFor={field}>{labels.sourceInput}</FieldLabel>
          <Textarea
            id={field}
            dir="ltr"
            ref={source}
            className="max-h-[35dvh] min-w-0 font-mono text-foreground"
            rows={9}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-invalid={failure !== null}
            {...(failure !== null ? { 'aria-describedby': `${field}-failure` } : {})}
            value={draft}
            onChange={(event) => {
              const value = event.target.value;
              setEditedSource(value === target.source ? undefined : value);
              setFailure(null);
            }}
          />
        </Field>
      ) : null}
      {failure ? (
        <p id={`${field}-failure`} role="alert" className="text-sm text-destructive">
          {failure === 'stale' ? labels.sourceStale : labels.sourceInvalid}
        </p>
      ) : null}
      <Button type="submit" className="justify-self-end" disabled={!target}>
        {apply}
      </Button>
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
  const [panel, setPanel] = useState<SourceTargets | null>(null);
  const labels = { ...editorSourceLabels, ...overrides };
  const current = () => isCurrent() && !editor.isDestroyed && editor.isEditable;
  const close = () => setPanel(null);
  return (
    <>
      {showTrigger ? (
        <Button
          type="button"
          variant="ghost"
          className="h-auto min-h-9 max-w-full whitespace-normal text-start"
          aria-label={labels.editBlockSource}
          title={labels.editBlockSource}
          aria-haspopup="dialog"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!current() || editor.view.composing) return;
            const commonmark = captureBlockMarkdown(editor, profile);
            const scripts =
              commonmark?.block.type.name === 'codeBlock' ? null : captureBlockMarkdown(editor, profile, 'scripts');
            setPanel({ commonmark, scripts });
          }}
        >
          <Code aria-hidden="true" data-icon="inline-start" />
          <span>{labels.editBlockSource}</span>
        </Button>
      ) : null}
      <ResponsiveDialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={labels.editBlockSource}
        description={requiresScripts(panel) ? labels.sourceScriptsRequired : labels.sourceDescription}
        closeLabel={cancel}
        finalFocus={() => (current() ? editor.view.dom : false)}
      >
        {panel?.commonmark || panel?.scripts ? (
          <SourceForm
            editor={editor}
            targets={panel}
            isCurrent={isCurrent}
            onClose={close}
            labels={labels}
            apply={apply}
          />
        ) : (
          <p>{labels.sourceUnavailable}</p>
        )}
      </ResponsiveDialog>
    </>
  );
}

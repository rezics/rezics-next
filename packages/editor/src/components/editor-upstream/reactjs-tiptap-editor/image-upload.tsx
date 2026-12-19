'use client';

// Adapted from src/components/SlashDialogTrigger/RenderDialogUploadImage.tsx; see README.md and LICENSE.
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ImageUp } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { editorCommandLabel, type RichTextEditorLabels } from '../../editor-labels.ts';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';

/** The product's upload/alt dialog hands the chosen file to the existing authorized attachment port. */
export function ImageUploadDialog({
  labels,
  accept,
  isCurrent,
  onInsert,
  onCancel,
}: {
  labels: RichTextEditorLabels;
  accept: readonly string[];
  isCurrent: () => boolean;
  onInsert: (file: File, alt: string | null) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState('');
  const [decorative, setDecorative] = useState(false);
  const unsupported = file !== null && !accept.includes(file.type);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open && isCurrent()) onCancel();
      }}
      title={labels.insertImage}
      description={editorCommandLabel(labels, 'imageAltHelp')}
      closeLabel={labels.cancel}
      finalFocus={() => false}
    >
      <form
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (isCurrent() && file && !unsupported && !composing.current)
            onInsert(file, decorative ? '' : alt.trim() ? alt : null);
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current) event.stopPropagation();
        }}
      >
        <Field>
          <FieldLabel className="sr-only" htmlFor={`${id}-file`}>
            {labels.uploadFile}
          </FieldLabel>
          <Button
            id={`${id}-file-button`}
            type="button"
            variant="outline"
            className="h-auto min-h-11 w-full whitespace-normal"
            aria-describedby={`${id}-selection`}
            onClick={() => {
              if (isCurrent()) fileInput.current?.click();
            }}
          >
            <ImageUp aria-hidden="true" />
            {labels.uploadFile}
          </Button>
          <input
            id={`${id}-file`}
            ref={fileInput}
            hidden
            type="file"
            accept={accept.join(',')}
            onChange={(event) => {
              if (isCurrent()) setFile(event.target.files?.[0] ?? null);
              event.target.value = '';
            }}
          />
          <p id={`${id}-selection`} role="status" className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
            {file ? <bdi>{file.name}</bdi> : labels.unsupportedImage}
          </p>
          {unsupported ? (
            <p role="alert" className="text-sm text-destructive">
              {labels.unsupportedImage}
            </p>
          ) : null}
        </Field>
        <Field orientation="horizontal" className="min-w-0">
          <Checkbox
            id={`${id}-decorative`}
            checked={decorative}
            onCheckedChange={(checked) => {
              if (isCurrent()) setDecorative(checked === true);
            }}
          />
          <FieldLabel htmlFor={`${id}-decorative`}>{editorCommandLabel(labels, 'imageDecorative')}</FieldLabel>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-alt`}>{labels.imageAlt}</FieldLabel>
          <Textarea
            id={`${id}-alt`}
            value={alt}
            disabled={decorative}
            onChange={(event) => {
              if (isCurrent()) setAlt(event.target.value);
            }}
          />
        </Field>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-auto min-h-7 max-w-full whitespace-normal pointer-coarse:min-h-11"
            onClick={() => {
              if (isCurrent()) onCancel();
            }}
          >
            {labels.cancel}
          </Button>
          <Button
            type="submit"
            className="h-auto min-h-7 max-w-full whitespace-normal pointer-coarse:min-h-11"
            disabled={!file || unsupported}
          >
            {labels.insertImage}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

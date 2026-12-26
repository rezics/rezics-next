'use client';

import { Button } from '@rezics/ui/shadcn/button';
import { LocateFixed } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import type { RichTextEditorLabels } from './editor-labels.ts';
import { imageTypes, type UploadAttachment, type UploadAttachmentActions } from './editor-uploads.ts';
import { productControlLabels } from './editor-upstream/reactjs-tiptap-editor/control-labels.ts';

export function EditorUploadLocation({
  label,
  editable,
  onLocate,
}: {
  label: string;
  editable: boolean;
  onLocate: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="pointer-coarse:size-11"
      title={label}
      aria-label={label}
      disabled={!editable}
      onClick={onLocate}
    >
      <LocateFixed aria-hidden="true" />
    </Button>
  );
}

export function EditorUploadControls({
  entry,
  labels,
  editable,
  actions,
  location,
  onReturn,
}: {
  entry: UploadAttachment;
  labels: RichTextEditorLabels;
  editable: boolean;
  actions: UploadAttachmentActions;
  location: ReactNode;
  onReturn: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const actionClass = 'h-auto min-h-9 max-w-full whitespace-normal pointer-coarse:min-h-11';
  const failed = entry.phase === 'failed';
  const status = failed
    ? labels.uploadFailed
    : entry.phase === 'stored'
      ? (labels.uploadInserting ?? productControlLabels.uploadInserting)
      : labels.uploading;
  return (
    <div
      role="group"
      aria-label={entry.file.name}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t py-2"
    >
      <p role={failed ? 'alert' : 'status'} aria-label={status} className="min-w-0 flex-1 wrap-break-word text-sm">
        {status} <bdi>{entry.file.name}</bdi>
      </p>
      {location}
      {failed ? (
        <div className="col-span-full flex min-w-0 flex-wrap gap-1">
          <Button
            type="button"
            variant="secondary"
            className={actionClass}
            disabled={!editable}
            onClick={(event) => {
              if (event.detail === 0) onReturn();
              actions.retry();
            }}
          >
            {labels.retryUpload}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            disabled={!editable}
            onClick={() => input.current?.click()}
          >
            {labels.uploadFile}
          </Button>
          <input
            ref={input}
            type="file"
            hidden
            accept={imageTypes.join(',')}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (editable && file) actions.replace(file);
            }}
          />
          <Button
            type="button"
            variant="ghost"
            className={actionClass}
            disabled={!editable}
            onClick={(event) => {
              if (event.detail === 0) onReturn();
              actions.dismiss();
            }}
          >
            {labels.dismissUpload}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

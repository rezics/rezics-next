import type { UploadAttachment, UploadAttachmentActions } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { AttachmentObservation } from '../upload-vocabulary';

function status(observation: AttachmentObservation | undefined, failed: boolean): string {
  if (failed && observation?.stage === 'insertion') return m.thread_attachment_insertion_failed();
  if (!observation) return failed ? m.editor_upload_unavailable() : m.editor_uploading();
  switch (observation.stage) {
    case 'reservation':
      return m.thread_attachment_reserving();
    case 'transfer':
      return m.thread_attachment_transferring();
    case 'processing':
      return m.thread_attachment_processing();
    case 'insertion':
      return m.thread_attachment_inserting();
    case 'failed': {
      switch (observation.refusal?.reason) {
        case 'rejected':
          return m.editor_upload_rejected();
        case 'closed':
          return m.editor_upload_closed();
        case 'type':
          return m.editor_upload_type();
        case 'too-large':
          return m.editor_upload_too_large();
        case 'rate-limited':
          return m.editor_upload_rate_limited({ seconds: observation.refusal.retryAfter ?? 1 });
        default:
          return observation.recovery === 'known-media'
            ? m.thread_attachment_known_unknown()
            : m.thread_attachment_reservation_unknown();
      }
    }
  }
}

function rowId(attachment: UploadAttachment) {
  return `composer-attachment-${attachment.id}`;
}

function fileLabel(attachment: UploadAttachment, pending: UploadAttachment[]) {
  const index = pending.indexOf(attachment);
  return (
    <>
      {index >= 0 && pending.length > 1 ? `${index + 1}/${pending.length} · ` : null}
      <bdi>{attachment.file.name}</bdi>
    </>
  );
}

export function ReviewAttachment({ pending, index = 0 }: { pending: UploadAttachment[]; index?: number }) {
  const attachment = pending[index];
  if (!attachment) return null;
  return (
    <Button
      type="button"
      variant="outline"
      className="ui-control min-w-0 max-w-full shrink"
      aria-controls={rowId(attachment)}
      onClick={(event) => {
        const row = event.currentTarget.ownerDocument.getElementById(rowId(attachment));
        row?.focus({ preventScroll: true });
        row?.scrollIntoView?.({ block: 'center' });
      }}
    >
      <span className="truncate">
        {m.thread_attachment_review()} · {fileLabel(attachment, pending)}
      </span>
    </Button>
  );
}

/** The single row of controls delegates all editor operations to its original owner. */
export function ComposerAttachmentRow({
  attachment,
  pending,
  location,
  observation,
  actions,
  current,
}: {
  attachment: UploadAttachment;
  pending: UploadAttachment[];
  location: ReactNode;
  observation: AttachmentObservation | undefined;
  actions: UploadAttachmentActions;
  current: () => boolean;
}) {
  const label = useId();
  const next = pending.indexOf(attachment) + 1;
  const input = useRef<HTMLInputElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const failed = attachment.phase === 'failed' || observation?.stage === 'failed';
  const insertionFailed = failed && observation?.stage === 'insertion';
  const retry =
    attachment.phase === 'failed' &&
    (insertionFailed || observation?.recovery === 'exact' || observation?.recovery === 'known-media');
  // An uncertain reserve cannot be disguised as a fresh command. Definitive local
  // validation/native rejection and a still-running selection can be replaced.
  const replace = !failed || insertionFailed || observation?.recovery === 'replace';
  function deliberate(operation: () => void) {
    if (!current()) return;
    const element = host.current;
    const editor = element?.closest('[data-slot="rich-text-editor"]')?.querySelector<HTMLElement>('.ProseMirror');
    const focused = document.activeElement;
    const returning = focused && element?.contains(focused);
    operation();
    // Restore synchronously only for this control. No delayed focus competes with a later action.
    if (
      returning &&
      current() &&
      (document.activeElement === focused || (!focused.isConnected && document.activeElement === document.body))
    )
      editor?.focus();
  }
  return (
    <div
      ref={host}
      id={rowId(attachment)}
      role="group"
      tabIndex={-1}
      aria-labelledby={label}
      aria-describedby={`${label}-file ${label}-status`}
      className="my-2 min-w-0 scroll-mb-[calc(var(--bottom-nav-height,0px)+10rem)] border-t border-border py-3 text-sm focus:outline-2 focus:outline-offset-2 focus:outline-ring"
    >
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p id={label} className="font-medium">
            {attachment.alt || m.thread_attachment_image()}
          </p>
          <p id={`${label}-file`} className="text-xs text-muted-foreground">
            {fileLabel(attachment, pending)}
          </p>
        </div>
        {location}
      </div>
      <p
        id={`${label}-status`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="mt-1 [overflow-wrap:anywhere]"
      >
        {status(observation, failed)}
      </p>
      {failed ? (
        <p className="mt-1 text-muted-foreground [overflow-wrap:anywhere]">
          {insertionFailed
            ? m.thread_attachment_insertion_retry()
            : observation?.recovery === 'exact'
              ? m.thread_attachment_exact_retry()
              : observation?.recovery === 'known-media'
                ? m.thread_attachment_resume()
                : observation?.recovery === 'replace'
                  ? m.thread_attachment_replace_advice()
                  : m.thread_attachment_no_recovery()}
        </p>
      ) : null}
      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
        {retry ? (
          <Button
            type="button"
            variant="secondary"
            className="ui-control"
            onClick={() => {
              deliberate(actions.retry);
            }}
          >
            {m.editor_retry_upload()}
          </Button>
        ) : null}
        {replace ? (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              if (current()) input.current?.click();
            }}
          >
            {m.thread_attachment_replace()}
          </Button>
        ) : null}
        <Button type="button" variant="ghost" className="ui-control" onClick={() => deliberate(actions.dismiss)}>
          {m.thread_attachment_remove()}
        </Button>
      </div>
      {replace ? (
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={m.thread_attachment_replace()}
          accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) deliberate(() => actions.replace(file));
          }}
        />
      ) : null}
      <p className="mt-1 text-xs text-muted-foreground">{m.thread_attachment_local_remove()}</p>
      {next > 0 && next < pending.length ? (
        <div className="mt-2">
          <ReviewAttachment pending={pending} index={next} />
        </div>
      ) : null}
    </div>
  );
}

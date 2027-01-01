import { useLayoutEffect, useRef, useState } from 'react';
import { ImportAction } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { newVndbKey, type VndbRow } from './contract';
import { VndbLabelEditor } from './label-editor';
import { VndbLabelItems } from './label-items';
import { dispatchLabelReview, labelCommand, type LabelCommand, type LabelResponse } from './label-review';
import { vndbLabels } from './server';
import type { VndbVisit } from './visit';

type Preview = Extract<LabelResponse, { kind: 'page' }> & { after: number };

/** One private upload, one consent, no implicit write on open or pagination. */
export function VndbLabels({
  visit,
  uploadId,
  rows,
  visible,
  disabled,
  onHold,
  send,
}: {
  visit: VndbVisit;
  uploadId: string;
  rows: VndbRow[];
  visible: VndbRow[];
  disabled: boolean;
  onHold: (value: boolean) => void;
  send?: (command: LabelCommand) => Promise<LabelResponse>;
}) {
  const [observation, setObservation] = useState(0);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<LabelCommand | null>(null);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      onHold(false);
    };
  }, [onHold]);

  async function run(command: LabelCommand) {
    const current = () => active.current && visit.current();
    if (disabled || pending.current || !current()) return;
    try {
      labelCommand(command);
    } catch {
      setMessage(m.library_bangumi_label_outcome_invalid());
      return;
    }
    pending.current = true;
    setBusy(true);
    onHold(true);
    setRetry(null);
    setMessage('');
    let uncertain = false;
    try {
      const response = await dispatchLabelReview(
        command,
        preview?.after ?? -1,
        current,
        send ??
          ((value) =>
            vndbLabels({
              data: { sender: visit.subject, uploadId, command: value },
              headers: { 'X-CSRF-Token': visit.csrfToken },
              signal: visit.controller.signal,
            })),
      );
      if (!response || !current()) return;
      const { result, read, after } = response;
      if (response.retry) {
        uncertain = true;
        setRetry(response.retry);
        setMessage(m.library_import_uncertain());
        return;
      }
      if (read.kind === 'page' && read.page.uploadId === uploadId) {
        const expected = result.kind === 'saved' ? result.previewId : preview?.page.previewId;
        if (expected && expected !== read.page.previewId)
          setMessage(m.library_bangumi_label_mapping_changed_needs_review());
        else if (result.kind === 'saved' && result.stopped) setMessage(m.library_bangumi_stopped());
        setObservation((n) => n + 1);
        setPreview({ ...read, after });
        setEditing(false);
      } else if (read.kind === 'absent' && command.kind === 'page' && !preview) {
        setEditing(true);
      } else if (read.kind === 'denied' || read.kind === 'absent') {
        setPreview(null);
        setEditing(false);
        setMessage(read.kind === 'denied' ? m.library_import_denied() : m.library_import_missing_upload());
      } else if (read.kind === 'refused' && command.kind === 'review') {
        setMessage(m.library_bangumi_label_conflict_help());
      } else {
        // Acknowledged writes need a read, never a second consent or a replay with changed items.
        setPreview(null);
        setEditing(false);
        setMessage(m.library_vndb_unavailable());
      }
    } finally {
      if (current()) {
        pending.current = false;
        setBusy(false);
        onHold(uncertain);
        heading.current?.focus();
      }
    }
  }

  const open = editing || !!preview;
  return (
    <section className="min-w-0 max-w-3xl space-y-3 [overflow-wrap:anywhere]" aria-busy={busy}>
      <h2 className="text-lg font-semibold" tabIndex={-1} ref={heading}>
        {m.library_vndb_label_heading()}
      </h2>
      <p className="text-sm text-muted-foreground">{m.library_vndb_label_help()}</p>
      {open ? <p className="text-sm">{m.library_vndb_label_consent()}</p> : null}
      {busy || message ? <p role="status">{busy ? m.library_vndb_loading_review() : message}</p> : null}
      {retry ? (
        <ImportAction disabled={busy || disabled} type="button" onClick={() => void run(retry)}>
          {m.library_bangumi_label_retry_original()}
        </ImportAction>
      ) : null}
      <fieldset disabled={disabled || busy || !!retry} className="min-w-0 space-y-3">
        {!open ? (
          <ImportAction type="button" variant="outline" onClick={() => void run({ kind: 'page', after: -1 })}>
            {m.library_anilist_labels_review()}
          </ImportAction>
        ) : null}
        {editing ? (
          <VndbLabelEditor
            rows={rows}
            visible={visible}
            onReview={(body) => void run({ kind: 'review', key: newVndbKey(), body })}
          />
        ) : null}
        {editing && preview ? (
          <ImportAction type="button" variant="outline" onClick={() => void run({ kind: 'page', after: -1 })}>
            {m.library_bangumi_return_review()}
          </ImportAction>
        ) : null}
        {!editing && preview ? (
          <VndbLabelItems
            key={observation}
            {...preview}
            onCommand={(command) => void run(command)}
            onEdit={() => setEditing(true)}
          />
        ) : null}
      </fieldset>
    </section>
  );
}

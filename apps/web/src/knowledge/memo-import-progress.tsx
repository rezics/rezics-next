import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { downloadLocalBlob } from '../shell/local-download';
import { progressFile, readProgress, recordSource, type RecordProposal } from './memo-import-record';
import type { MemoImportVisit } from './memo-import-visit';
import type { MemoOperations } from './memo-workspace';
import { KnowledgeDetails, knowledgeControl } from './workspace';

export function ImportProgress({
  visit,
  operations,
  file,
}: {
  visit: MemoImportVisit;
  operations: MemoOperations;
  file: File;
}) {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const input = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(false);
  const [source, setSource] = useState<string>();
  const [proposal, setProposal] = useState<RecordProposal>();
  const [status, setStatus] = useState<'reading' | 'invalid' | 'failed' | 'requested'>();
  const state = visit.snapshot();
  const review = state.review!;
  useEffect(() => {
    setStatus((previous) => (previous === 'requested' ? undefined : previous));
  }, [state.skipped, state.results]);
  const admitted = () =>
    viewer &&
    operations.current() &&
    operations.can('create') &&
    operations.can('read') &&
    operations.can('list') &&
    visit.snapshot().review === review;
  useEffect(() => {
    if (!viewer || !opened) return;
    let live = true;
    recordSource(file, viewer)
      .then((key) => {
        if (live) setSource(key);
      })
      .catch(() => {
        if (live) setStatus('failed');
      });
    return () => {
      live = false;
    };
  }, [opened, viewer, file]);
  if (!admitted()) return null;
  const download =
    state.saved.size ||
    state.skipped.size ||
    state.recorded.size ||
    [...state.results.values()].some((value) => value === 'uncertain' || value === 'review');
  const busy = !!state.working || !source || status === 'reading';

  async function load(record: File) {
    if (!admitted() || !source || !visit.canResume()) return;
    setProposal(undefined);
    setStatus('reading');
    try {
      const next = await readProgress(record, source, review);
      if (!admitted()) return;
      setProposal(next);
      setStatus(undefined);
    } catch {
      if (admitted()) setStatus('invalid');
    }
  }

  return (
    <KnowledgeDetails label={m.notes_import_record()} onReveal={() => setOpened(true)}>
      <p className="text-xs leading-relaxed text-muted-foreground">{m.notes_import_record_private()}</p>
      <div className="flex flex-wrap items-center gap-2">
        {visit.canResume() && (
          <>
            <input
              hidden
              type="file"
              accept=".json"
              ref={input}
              disabled={busy}
              aria-label={m.notes_import_record_open()}
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                if (selected) void load(selected);
                event.currentTarget.value = '';
              }}
            />
            <Button
              type="button"
              className={knowledgeControl}
              variant="outline"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {m.notes_import_record_open()}
            </Button>
            {proposal && (
              <>
                <p>
                  {m.notes_import_record_summary({
                    copies: proposal.recorded.size,
                    skips: proposal.skipped.size,
                    pending: [...proposal.uncertain].filter((number) => !proposal.skipped.has(number)).length,
                  })}
                </p>
                <Button
                  type="button"
                  className={knowledgeControl}
                  disabled={busy}
                  onClick={() => {
                    if (admitted()) visit.resume(proposal);
                    setProposal(undefined);
                  }}
                >
                  {m.notes_import_record_apply()}
                </Button>
                <Button
                  type="button"
                  className={knowledgeControl}
                  variant="ghost"
                  onClick={() => setProposal(undefined)}
                >
                  {m.editor_workbench_close()}
                </Button>
              </>
            )}
          </>
        )}
        {!!download && (
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            disabled={busy}
            onClick={() => {
              if (!source || !admitted() || state !== visit.snapshot() || state.working) return;
              try {
                downloadLocalBlob(progressFile(source, review, state), 'memo-progress-' + Date.now() + '.json');
                setStatus('requested');
              } catch {
                setStatus('failed');
              }
            }}
          >
            {m.notes_import_record_save()}
          </Button>
        )}
        {!download && !visit.canResume() && <p>{m.notes_import_record_fresh()}</p>}
      </div>
      <p role="status" className="text-sm empty:hidden">
        {status === 'failed'
          ? m.notes_import_record_failed()
          : status === 'invalid'
            ? m.notes_import_record_invalid()
            : status === 'requested'
              ? m.notes_import_record_requested()
              : busy && !state.working
                ? m.thread_portable_reading()
                : null}
      </p>
    </KnowledgeDetails>
  );
}

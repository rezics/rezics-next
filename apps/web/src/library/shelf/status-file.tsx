import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { PersonalShelfOrigin } from './personal-shelf-origin';
import { readStatusEntries } from './status-file-read';
import { openStatusFile, readStatusInput, type StatusFileSource } from './status-proposal';

type Visit = Pick<StatusFileSource, 'viewer' | 'current' | 'read'>;
type Draft = NonNullable<Awaited<ReturnType<typeof openStatusFile>>>;
const operations = [
  'library_entry.get',
  'library_operation.preview',
  'library_operation.get',
  'library_operation.outcomes',
  'library_operation.confirm',
] as const;

export function useStatusFile(launcher: RefObject<HTMLButtonElement | null>) {
  const origin = useContext(PersonalShelfOrigin);
  const [visit, setVisit] = useState<Visit | null>(null);
  useLayoutEffect(() => {
    if (!visit) return;
    const retire = () => setVisit(null);
    const inspect = () => {
      if (!visit.current()) retire();
    };
    inspect();
    const unwatch = origin?.watch(inspect);
    window.addEventListener('pagehide', retire);
    return () => {
      unwatch?.();
      window.removeEventListener('pagehide', retire);
    };
  }, [origin, visit]);
  const viewer = origin?.viewer();
  if (!origin || !viewer || !origin.capture(...operations)() || !origin.headers().get('x-csrf-token')) return null;
  return {
    launcher,
    visit: visit?.current() ? visit : null,
    close: () => setVisit(null),
    open() {
      const admitted = origin.capture(...operations);
      const headers = origin.headers();
      const current = () => admitted() && origin.viewer() === viewer;
      if (!current() || !headers.get('x-csrf-token')) return;
      setVisit({
        viewer,
        current,
        read: (subjectIds, signal) => readStatusEntries({ data: { viewer, subjectIds }, headers, signal }),
      });
    },
  };
}

export function StatusFileDialog({
  file,
  previewRef,
  blocked,
  children,
}: {
  file: NonNullable<ReturnType<typeof useStatusFile>>;
  previewRef: RefObject<HTMLElement | null>;
  blocked: boolean;
  children: (draft: Draft, proceed: () => void) => ReactNode;
}) {
  const toPreview = useRef(false);
  const { visit, launcher, close } = file;
  useLayoutEffect(() => {
    if (visit) toPreview.current = false;
  }, [visit]);
  return (
    <ResponsiveDialog
      open={!!visit}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      finalFocus={() => (toPreview.current && previewRef.current) || launcher.current || false}
      title={m.ai_handoff_status_file()}
      description={null}
      closeLabel={m.library_destination_close()}
      className="sm:max-w-lg"
    >
      {visit && (
        <FileReview visit={visit} blocked={blocked}>
          {(draft) =>
            children(draft, () => {
              toPreview.current = true;
              close();
            })
          }
        </FileReview>
      )}
    </ResponsiveDialog>
  );
}

function FileReview({
  visit,
  blocked,
  children,
}: {
  visit: Visit;
  blocked: boolean;
  children: (draft: Draft) => ReactNode;
}) {
  const [draft, setDraft] = useState<Draft>();
  const [state, setState] = useState<'idle' | 'loading' | 'invalid'>('idle');
  const attempt = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => attempt.current?.abort(), []);

  async function review(file: File) {
    if (!visit.current()) return;
    attempt.current?.abort();
    const request = new AbortController();
    attempt.current = request;
    setState('loading');
    let result = null;
    try {
      result = await openStatusFile(await readStatusInput(file), visit, request.signal);
    } catch {
      // Never display file contents or a partial set after an interrupted read.
    }
    if (request.signal.aborted || !visit.current()) return;
    if (result) setDraft(result);
    else setState('invalid');
  }

  if (blocked) return <p role="alert">{m.ai_handoff_status_file_busy()}</p>;
  if (draft) return children(draft);
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <ImportFileField
        label={m.ai_handoff_status_file_label()}
        accept=".json,application/json"
        guidance={m.ai_handoff_status_file_help()}
        error={state === 'invalid' ? m.ai_handoff_status_file_invalid() : ''}
        onChange={(event) => {
          const input = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (input) void review(input);
        }}
      />
      {state === 'loading' && <p role="status">{m.discovery_loading()}</p>}
    </div>
  );
}
